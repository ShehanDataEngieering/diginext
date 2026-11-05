import assert from 'node:assert/strict'
import { test } from 'node:test'
import { read, utils, write } from 'xlsx'
import type { ImportSummary, Item, ItemUnitWithDetails, Project, Transfer } from '../../src/shared/ipc'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'

async function fixture() {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => {
    try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } }
  }
  try {
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db)
    const request = (path: string, method = 'GET', body?: string) => fetch(`${service!.url}${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body,
      signal: AbortSignal.timeout(15_000)
    })
    const read = async <T>(path: string): Promise<T> => {
      const response = await request(path)
      assert.equal(response.status, 200, `public state read must succeed: ${path}`)
      return response.json()
    }
    const create = async <T>(path: string, body: unknown): Promise<T> => {
      const response = await request(path, 'POST', JSON.stringify(body))
      assert.equal(response.status, 201, `public fixture creation must succeed: ${path}`)
      return response.json()
    }
    const state = async () => {
      const [projects, items, units, transfers] = await Promise.all([
        read<Project[]>('/v1/projects'), read<Item[]>('/v1/items'),
        read<ItemUnitWithDetails[]>('/v1/item-units'), read<Transfer[]>('/v1/transfers')
      ])
      return { projects, items, units, transfers }
    }
    return { database, request, create, state, cleanup }
  } catch (error) { await cleanup(); throw error }
}

test('workbook HTTP import rolls back earlier project stock assignment and transfer changes after a real failure and retries identical bytes', { timeout: 90_000 }, async () => {
  const run = await fixture()
  try {
    const source = await run.create<Project>('/v1/projects', {
      name: 'Rollback source', location: 'Synthetic source site', updatedBy: null, lastUpdatedDate: '2026-10-01'
    })
    const harness = await run.create<Item>('/v1/items', { category: 'Safety Related Items', name: 'Existing harness', initialStock: 0 })
    const moved = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: harness.id, serialId: 'WB-ROLLBACK-MOVE', assignedProjectId: source.id,
      status: 'In Use', auditDate: '2026-10-01', remarks: 'Original condition', photoEvidenceRef: null
    })
    const before = await run.state()
    assert.equal(before.units.length, 1)
    assert.equal(before.items[0].initialStock, 1)
    assert.deepEqual(before.transfers, [])

    // Independent workbook fixture. Its fixed marker supplies a deterministic
    // import timestamp; no application parser or workbook builder is invoked.
    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety Related Items', 1, 'Existing harness', 1, 'WB-ROLLBACK-MOVE', '', ''])
    rows.push(['', 'Site Tools', 2, 'Rollback new kit', 1, 'WB-ROLLBACK-NEW', '05/11/2026', 'Added before controlled failure'])
    rows.push(['', 'Safety Related Items', 3, 'Ear Muffs', 2, '', '', ''])
    rows.push(['', 'Site Tools', 4, 'Rollback fail kit', 1, 'WB-ROLLBACK-FAIL', '05/11/2026', 'Controlled import failure'])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', 0],
      ['projectName', 'Workbook rollback target'], ['exportedAt', '2026-11-05T10:00:00.000Z']
    ]), '_diginext_meta')
    const bytes: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx' })
    const payload = JSON.stringify({ fileName: 'Inventory - Workbook rollback target.xlsx', dataBase64: bytes.toString('base64') })
    const importWorkbook = () => run.request('/v1/workbooks/import', 'POST', payload)

    // All control objects live in this invocation's guarded owned schema.
    // The sequence records only fault-seam activation: nextval survives the
    // transaction rollback. Application state is verified through HTTP below.
    await run.database.db.exec(`
      CREATE SEQUENCE controlled_workbook_fault_marker;
      CREATE FUNCTION controlled_workbook_import_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.serial_id = 'WB-ROLLBACK-FAIL' THEN
          IF NOT EXISTS (
            SELECT 1 FROM item_units WHERE serial_id = 'WB-ROLLBACK-NEW'
              AND assigned_project_id = NEW.assigned_project_id
          ) OR NOT EXISTS (
            SELECT 1 FROM transfers WHERE serial_id = 'WB-ROLLBACK-MOVE'
              AND to_project_id = NEW.assigned_project_id
          ) OR (SELECT COUNT(*) FROM item_units u JOIN items i ON i.id = u.item_id
                WHERE u.assigned_project_id = NEW.assigned_project_id
                  AND u.serial_id IS NULL AND i.name = 'Ear Muffs') <> 2 THEN
            RAISE EXCEPTION 'controlled workbook fault requires preceding import writes';
          END IF;
          PERFORM nextval('controlled_workbook_fault_marker');
          RAISE EXCEPTION 'controlled workbook failure after preceding writes';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER controlled_workbook_import_failure BEFORE INSERT ON item_units
        FOR EACH ROW EXECUTE FUNCTION controlled_workbook_import_failure();
    `)
    const rejected = await importWorkbook()
    assert.equal(rejected.status, 503, 'a real mid-import database failure must remain an unsuccessful HTTP request')
    assert.deepEqual(await rejected.json(), { error: 'Inventory service is unavailable. Try again shortly.' },
      'failed imports must expose only the static availability error, never SQL or trigger diagnostics')
    const fault = await run.database.db.queryOne('SELECT last_value, is_called FROM controlled_workbook_fault_marker')
    assert.equal(fault?.is_called, true, 'the controlled failure must occur after earlier real import mutations')
    assert.equal(Number(fault?.last_value), 1, 'the owned mid-import failure must have been reached exactly once')
    assert.deepEqual(await run.state(), before,
      'failed imports must roll back all project item unit stock assignment and transfer changes')

    await run.database.db.exec(`
      DROP TRIGGER controlled_workbook_import_failure ON item_units;
      DROP FUNCTION controlled_workbook_import_failure();
      DROP SEQUENCE controlled_workbook_fault_marker;
    `)
    const recovered = await importWorkbook()
    assert.equal(recovered.status, 200, 'retrying identical workbook bytes must recover after the owned database fault is removed')
    const summary: ImportSummary = await recovered.json()
    const after = await run.state()
    assert.equal(after.projects.length, 2, 'retry must create exactly one target project')
    const target = after.projects.find((project) => project.name === 'Workbook rollback target')
    assert.ok(target)
    assert.equal(target.status, 'active')
    assert.deepEqual(after.projects.find((project) => project.id === source.id), source, 'import retry must preserve the source project metadata')
    assert.deepEqual(summary, {
      projectId: target.id, projectName: 'Workbook rollback target', importedAt: '2026-11-05T10:00:00.000Z',
      projectCreated: true, itemsCreated: 3, unitsAdded: 4, unitsUpdated: 0, unitsRemoved: 0, transfersCreated: 1, unitsSkipped: 0,
      details: [
        { type: 'transferred', itemName: 'Existing harness', serialId: 'WB-ROLLBACK-MOVE', fromProject: 'Rollback source', toProject: 'Workbook rollback target', notes: 'Transferred to this project' },
        { type: 'added', itemName: 'Rollback new kit', serialId: 'WB-ROLLBACK-NEW', notes: 'New unit — created and assigned to this project' },
        { type: 'added', itemName: 'Ear Muffs', serialId: null, notes: 'Quantity increased by 2 (0 → 2)' },
        { type: 'added', itemName: 'Rollback fail kit', serialId: 'WB-ROLLBACK-FAIL', notes: 'New unit — created and assigned to this project' }
      ]
    }, 'same-payload retry must return the exact reconciled import summary')
    assert.deepEqual(after.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)), [
      { name: 'Ear Muffs', stock: 2 }, { name: 'Existing harness', stock: 1 },
      { name: 'Rollback fail kit', stock: 1 }, { name: 'Rollback new kit', stock: 1 }
    ], 'retry must retain exact serialized and quantity-only stocks without partial-import duplicates')
    assert.equal(after.units.length, 5, 'retry must persist only the original unit and four new units')
    for (const unit of after.units) {
      assert.equal(unit.assignedProjectId, target.id, 'every reconciled unit must land at the target project')
      assert.equal(unit.status, 'In Use')
    }
    assert.deepEqual(after.units.find((unit) => unit.id === moved.id), { ...moved, assignedProjectId: target.id, projectName: target.name },
      'import transfer must preserve the existing unit identity and metadata')
    assert.equal(after.units.filter((unit) => unit.itemName === 'Ear Muffs' && unit.serialId === null).length, 2)
    for (const [serial, remarks] of [['WB-ROLLBACK-NEW', 'Added before controlled failure'], ['WB-ROLLBACK-FAIL', 'Controlled import failure']]) {
      const saved = after.units.find((unit) => unit.serialId === serial)
      assert.ok(saved)
      assert.equal(saved.auditDate, '2026-11-05')
      assert.equal(saved.remarks, remarks)
    }
    assert.equal(after.transfers.length, 1, 'retry must leave exactly one committed import transfer')
    const { id: transferId, date, ...transfer } = after.transfers[0]
    assert.ok(Number.isSafeInteger(transferId) && transferId > 0)
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/)
    assert.deepEqual(transfer, { itemId: harness.id, serialId: 'WB-ROLLBACK-MOVE', qty: 1,
      fromProjectId: source.id, toProjectId: target.id, transferredBy: 'Excel Import', authorizedBy: null,
      notes: 'Transferred via Workbook rollback target sheet import', status: 'Completed' },
    'retry must preserve the exact source and destination of the one committed transfer')
  } finally { await run.cleanup() }
})

test('workbook HTTP import reports a genuine unreadable decoder failure as a safe input error without changing saved inventory', { timeout: 60_000 }, async () => {
  // Qualify the fixture with the real external decoder, before DB/Auth setup.
  // A complete XLSX is readable; its truncated ZIP is not a readable no-layout
  // workbook or arbitrary text that SheetJS might legitimately accept as CSV.
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    ['Category', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'],
    ['Safety', 'Decoder fixture harness', 1, 'DECODER-FIXTURE-01', '05/11/2026', 'Independent decoder fixture']
  ]), 'Inventory')
  const complete: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx' })
  assert.equal(read(complete, { type: 'buffer' }).SheetNames[0], 'Inventory')
  const corrupt = complete.subarray(0, 64)
  assert.throws(() => read(corrupt, { type: 'buffer' }), Error,
    'the corrupt fixture must make the real SheetJS workbook decoder throw')
  const run = await fixture()
  try {
    const project = await run.create<Project>('/v1/projects', {
      name: 'Decoder retained site', location: 'Synthetic decoder fixture site', updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await run.create<Item>('/v1/items', { category: 'Safety', name: 'Decoder retained harness', initialStock: 0 })
    const unit = await run.create<ItemUnitWithDetails>('/v1/item-units', { itemId: item.id, serialId: 'DECODER-KEEP-01',
      assignedProjectId: null, status: 'Available', auditDate: '2026-11-05', remarks: 'Preserve existing inventory', photoEvidenceRef: null })
    const assignment = await run.request('/v1/item-units/move', 'POST', JSON.stringify({ unitIds: [unit.id], toProjectId: project.id,
      date: '2026-11-05', transferredBy: 'QA fixture', authorizedBy: null, notes: 'Existing history for decoder test' }))
    assert.equal(assignment.status, 200)
    assert.deepEqual(await assignment.json(), { movedCount: 1, skippedRetired: 0 })
    const before = await run.state()
    assert.equal(before.projects.length, 1)
    assert.equal(before.items[0].initialStock, 1)
    assert.equal(before.units.length, 1)
    assert.equal(before.transfers.length, 1)
    const response = await run.request('/v1/workbooks/import', 'POST', JSON.stringify({
      fileName: 'Inventory - Decoder retained site.xlsx', dataBase64: corrupt.toString('base64'),
      expectedProjectId: project.id, reconcileOnly: false
    }))
    const body = await response.json()
    assert.deepEqual(await run.state(), before,
      'unreadable workbook input must leave public project item unit stock and transfer state unchanged')
    assert.equal(response.status, 400, 'unreadable workbook decoder failures must return a safe HTTP input error')
    assert.deepEqual(body, { error: 'The workbook could not be read. Check the file and try again.' },
      'unreadable workbook responses must contain only the static public input error without decoder diagnostics')
  } finally { await run.cleanup() }
})
