import { movementFixtures } from '../support/movementFixtures'
import assert from 'node:assert/strict'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { test } from 'node:test'
import { read, utils, write } from 'xlsx'
import { HANDOVER_ACTIONS, type Handover, type HandoverInput, type ImportSummary, type Item, type ItemUnitWithDetails,
  type Project, type Transfer, type WorkbookImportInput } from '../../src/shared/ipc'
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
    const fixtureInputs = movementFixtures(async () => { const response = await fetch(`${service!.url}/v1/item-units`, { headers: { Authorization: `Bearer ${token}` } }); assert.equal(response.status, 200); return response.json() })
    const request = async (path: string, method = 'GET', body?: string) => fetch(`${service!.url}${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: await fixtureInputs.text(path, method, body),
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
    return { database, request, create, state, cleanup, url: service.url, token, identity: { id: account.id, email: account.email } }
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
    assert.deepEqual(after.units.find((unit) => unit.id === moved.id), { ...moved, movementRevision: 2, assignedProjectId: target.id, projectName: target.name },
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

test('workbook HTTP import rejects a different selected project as a safe conflict without changing saved inventory', { timeout: 60_000 }, async () => {
  // Independent readable XLSX, not an application export or parser stub. The
  // zero marker ID and new name exercise name resolution inside the import
  // transaction before the selected-project guard rejects the workbook.
  const workbook = utils.book_new()
  const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
  rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
  rows.push(['', 'Safety', 1, 'Mismatch retained harness', 1, 'MISMATCH-KEEP-01', '31/10/2026', 'Must not overwrite saved metadata'])
  rows.push(['', 'Site Tools', 2, 'Mismatch new manual kit', 2, '', '', ''])
  utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', 0],
    ['projectName', 'Mismatch workbook new site'], ['exportedAt', '2026-11-05T10:00:00.000Z']
  ]), '_diginext_meta')
  const bytes: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx' })
  const readable = read(bytes, { type: 'buffer' })
  assert.deepEqual(readable.SheetNames, ['in', '_diginext_meta'])
  assert.equal(readable.Sheets.in.D10?.v, 'Item Name')
  assert.equal(readable.Sheets.in.F10?.v, 'Serial Number/s')
  assert.equal(readable.Sheets._diginext_meta.B3?.v, 0)
  assert.equal(readable.Sheets._diginext_meta.B4?.v, 'Mismatch workbook new site')

  const run = await fixture()
  try {
    const selected = await run.create<Project>('/v1/projects', {
      name: 'Mismatch selected handover site', location: 'Synthetic selected site', updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await run.create<Item>('/v1/items', { category: 'Safety', name: 'Mismatch retained harness', initialStock: 0 })
    const unit = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: item.id, serialId: 'MISMATCH-KEEP-01', assignedProjectId: null, status: 'Available',
      auditDate: '2026-10-01', remarks: 'Keep existing handover metadata', photoEvidenceRef: null
    })
    const assignment = await run.request('/v1/item-units/move', 'POST', JSON.stringify({
      unitIds: [unit.id], toProjectId: selected.id, date: '2026-11-05',
      transferredBy: 'QA fixture', authorizedBy: null, notes: 'Existing history before mismatched import'
    }))
    assert.equal(assignment.status, 200)
    assert.deepEqual(await assignment.json(), { movedCount: 1, skippedRetired: 0 })
    const before = await run.state()
    assert.equal(before.projects.length, 1)
    assert.equal(before.projects[0].name, 'Mismatch selected handover site')
    assert.equal(before.items[0].initialStock, 1)
    assert.equal(before.units.length, 1)
    assert.equal(before.units[0].assignedProjectId, selected.id)
    assert.equal(before.transfers.length, 1)

    const response = await run.request('/v1/workbooks/import', 'POST', JSON.stringify({
      fileName: 'Inventory - Mismatch workbook new site.xlsx', dataBase64: bytes.toString('base64'),
      expectedProjectId: selected.id, reconcileOnly: true
    }))
    const body = await response.json()
    assert.deepEqual(await run.state(), before,
      'a mismatched workbook must roll back its newly resolved project and preserve all public inventory and transfer state')
    assert.equal(response.status, 409, 'a workbook for a different selected project must return a safe HTTP conflict')
    assert.deepEqual(body, {
      error: 'This workbook does not match the selected project. Choose the matching workbook and try again.'
    }, 'project mismatch responses must contain only the static public conflict error')
  } finally { await run.cleanup() }
})

test('workbook and handover HTTP operations independently deny unverified identities before reading request bodies', { timeout: 120_000 }, async () => {
  const run = await fixture()
  try {
    const active = await run.create<Project>('/v1/projects', {
      name: 'Protected workbook site', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const closed = await run.create<Project>('/v1/projects', {
      name: 'Protected handover site', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await run.create<Item>('/v1/items', { category: 'Safety', name: 'Protected harness', initialStock: 0 })
    const activeUnit = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: item.id, serialId: 'WB-AUTH-ACTIVE', assignedProjectId: null, status: 'Available',
      photoEvidenceRef: null, auditDate: '2026-10-01', remarks: 'Retain active inventory'
    })
    const assignment = await run.request('/v1/item-units/move', 'POST', JSON.stringify({
      unitIds: [activeUnit.id], toProjectId: active.id, date: '2026-11-05',
      transferredBy: 'QA fixture', authorizedBy: null, notes: 'Retain protected transfer history'
    }))
    assert.equal(assignment.status, 200)
    assert.deepEqual(await assignment.json(), { movedCount: 1, skippedRetired: 0 })
    const closedUnit = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: item.id, serialId: 'WB-AUTH-CLOSED', assignedProjectId: closed.id, status: 'In Use',
      photoEvidenceRef: null, auditDate: '2026-10-02', remarks: 'Retain saved handover'
    })
    const savedInput: HandoverInput = {
      projectId: closed.id, handoverDate: '2026-11-05', handedOverBy: 'QA fixture', receivedBy: null,
      notes: 'Protected saved handover', signatureRef: null,
      items: [{ itemUnitId: closedUnit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }]
    }
    const saved = await run.create<Handover>('/v1/handovers', savedInput)
    for (const id of [active.id, closed.id, activeUnit.id, saved.id]) assert.ok(Number.isSafeInteger(id) && id > 0)
    const byProject = await run.request(`/v1/handovers?projectId=${closed.id}`)
    assert.equal(byProject.status, 200)
    assert.deepEqual(await byProject.json(), [saved], 'the protected project-filtered list must contain a real saved handover')

    // Real readable bytes and valid identifiers/options keep authorization
    // failures distinct from a nonexistent record or invalid workbook layout.
    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety', 1, 'Protected harness', 1, 'WB-AUTH-ACTIVE', '05/11/2026', 'Unsigned edits must not land'])
    rows.push(['', 'Site Tools', 2, 'Protected manual kit', 2, '', '', ''])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', active.id],
      ['projectName', 'Protected workbook site'], ['exportedAt', '2026-11-05T10:00:00.000Z']
    ]), '_diginext_meta')
    const bytes: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx' })
    const readable = read(bytes, { type: 'buffer' })
    assert.equal(readable.Sheets.in.D10?.v, 'Item Name')
    assert.equal(readable.Sheets.in.F10?.v, 'Serial Number/s')
    assert.equal(readable.Sheets._diginext_meta.B3?.v, active.id)
    const importInput: WorkbookImportInput = {
      fileName: 'Inventory - Protected workbook site.xlsx', dataBase64: bytes.toString('base64'),
      expectedProjectId: active.id, reconcileOnly: false
    }
    const deniedHandoverInput: HandoverInput = {
      projectId: active.id, handoverDate: '2026-11-05', handedOverBy: 'Unsigned caller', receivedBy: null,
      notes: 'Unauthorized closeout must not land', signatureRef: null,
      items: [{ itemUnitId: activeUnit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }]
    }
    const operations: { method: 'GET' | 'POST'; path: string; body?: unknown }[] = [
      { method: 'POST', path: '/v1/workbooks/import', body: importInput },
      { method: 'POST', path: `/v1/workbooks/projects/${active.id}`, body: {} },
      { method: 'GET', path: '/v1/handovers' },
      { method: 'GET', path: `/v1/handovers?projectId=${closed.id}` },
      { method: 'POST', path: '/v1/handovers', body: deniedHandoverInput },
      { method: 'POST', path: `/v1/workbooks/handovers/${saved.id}`, body: {} }
    ]
    const protectedState = async () => {
      const [inventory, response] = await Promise.all([run.state(), run.request('/v1/handovers')])
      assert.equal(response.status, 200)
      const handovers: Handover[] = await response.json()
      return { ...inventory, handovers }
    }
    const before = await protectedState()
    assert.equal(before.projects.length, 2)
    assert.equal(before.projects.find((project) => project.id === active.id)?.status, 'active')
    assert.equal(before.items[0].initialStock, 2)
    assert.equal(before.units.length, 2)
    assert.equal(before.transfers.length, 1)
    assert.deepEqual(before.handovers, [saved])

    const parts = run.token.split('.')
    assert.equal(parts.length, 3)
    assert.ok(parts[2].length > 1)
    const forgedSignature = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1)
    const credentials: [string, string | undefined][] = [
      ['missing', undefined], ['invalid', 'Bearer not-a-session'],
      ['forged signature', `Bearer ${parts[0]}.${parts[1]}.${forgedSignature}`]
    ]
    // These are attacker-supplied claims about a real fixture account, never
    // trusted credentials or privileged database/provider headers.
    const identityHeaders = {
      'X-User-Id': run.identity.id, 'X-User-Email': run.identity.email, 'X-Authenticated-User-Id': run.identity.id
    }
    const assertDenied = async (response: Response, label: string) => {
      const body = await response.json()
      assert.equal(response.status, 401, `workbook and handover service must reject unverified identities: ${label}`)
      assert.equal(response.headers.get('www-authenticate'), 'Bearer', `denial must require a bearer session: ${label}`)
      assert.equal(response.headers.get('cache-control'), 'no-store', `denial must not be cached: ${label}`)
      assert.deepEqual(body, { error: 'Sign in again to load inventory.' },
        `denial must expose only the static sign-in error, no saved data or workbook bytes: ${label}`)
    }
    for (const [identity, authorization] of credentials) {
      for (const operation of operations) {
        const headers = { ...identityHeaders, 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) }
        await assertDenied(await fetch(`${run.url}${operation.path}`, {
          method: operation.method, headers, body: operation.body === undefined ? undefined : JSON.stringify(operation.body),
          signal: AbortSignal.timeout(15_000)
        }), `${identity} ${operation.method} ${operation.path}`)
        if (operation.method === 'POST') {
          for (const variant of [
            { contentType: 'application/json', body: '{', label: 'malformed JSON' },
            { contentType: 'text/plain', body: JSON.stringify(operation.body), label: 'wrong media type' }
          ]) {
            await assertDenied(await fetch(`${run.url}${operation.path}`, {
              method: 'POST', headers: { ...headers, 'Content-Type': variant.contentType }, body: variant.body,
              signal: AbortSignal.timeout(15_000)
            }), `${identity} ${operation.path} ${variant.label} before body parsing`)
          }
        }
      }
      assert.deepEqual(await protectedState(), before,
        `denied ${identity} operations must preserve public projects items units stocks transfers and handovers`)
    }

    for (const operation of operations.filter((operation) => operation.method === 'POST')) {
      // The real HTTP client deliberately never ends its larger declared body.
      // Missing bearer avoids a provider-latency dependency for this seam.
      const pending = httpRequest(new URL(`${run.url}${operation.path}`), {
        method: 'POST', agent: false,
        headers: { ...identityHeaders, 'Content-Type': 'application/json', 'Content-Length': '4096' }
      })
      try {
        const result = await new Promise<{ response: IncomingMessage; body: Buffer }>((resolve, reject) => {
          pending.once('error', reject)
          pending.setTimeout(10_000, () => pending.destroy(new Error('Incomplete-body authorization response timed out.')))
          pending.once('response', (response) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
            response.once('error', reject)
            response.once('end', () => resolve({ response, body: Buffer.concat(chunks) }))
          })
          pending.flushHeaders()
          pending.write('{"partial":')
        })
        assert.equal(pending.writableEnded, false, 'the service must respond while the caller body remains unfinished')
        assert.equal(result.response.statusCode, 401, `service must authenticate before reading an unfinished body: ${operation.path}`)
        assert.equal(result.response.headers['www-authenticate'], 'Bearer')
        assert.equal(result.response.headers['cache-control'], 'no-store')
        assert.deepEqual(JSON.parse(result.body.toString('utf8')), { error: 'Sign in again to load inventory.' })
        assert.equal(result.response.complete, true, 'the owned early-denial response must be completely drained')
      } finally { pending.destroy() }
    }
    assert.deepEqual(await protectedState(), before,
      'early denials of unfinished request bodies must preserve all public inventory and handover state')
  } finally { await run.cleanup() }
})

test('handover workbook HTTP enforces its one MiB JSON envelope and recovers with unchanged saved inventory', { timeout: 120_000 }, async () => {
  const { default: ExcelJS } = await import('exceljs')
  const run = await fixture()
  try {
    const source = await run.create<Project>('/v1/projects', {
      name: 'Envelope report source', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await run.create<Item>('/v1/items', { category: 'Safety', name: 'Envelope harness', initialStock: 0 })
    const unit = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: item.id, serialId: 'ENV-RETURN-01', assignedProjectId: source.id, status: 'In Use',
      auditDate: null, remarks: null, photoEvidenceRef: null
    })
    const input: HandoverInput = {
      projectId: source.id, handoverDate: '2026-11-05', handedOverBy: 'QA sender', receivedBy: 'QA receiver',
      notes: 'Envelope boundary recovery', signatureRef: null,
      items: [{ itemUnitId: unit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }]
    }
    const saved = await run.create<Handover>('/v1/handovers', input)
    assert.ok(Number.isSafeInteger(saved.id) && saved.id > 0)
    assert.equal(saved.items.length, 1)
    const publicState = async () => {
      const [inventory, response] = await Promise.all([run.state(), run.request('/v1/handovers')])
      assert.equal(response.status, 200, 'public handover state must remain readable')
      const handovers: Handover[] = await response.json()
      return { ...inventory, handovers }
    }
    const before = await publicState()
    assert.deepEqual(before.projects, [{ ...source, status: 'completed' }])
    assert.equal(before.items[0].initialStock, 1)
    assert.equal(before.units.length, 1)
    assert.equal(before.units[0].assignedProjectId, null)
    assert.equal(before.units[0].status, 'Available')
    assert.deepEqual(before.transfers, [])
    assert.deepEqual(before.handovers, [saved])
    const route = `/v1/workbooks/handovers/${saved.id}`
    const expectedName = 'Handover - Envelope report source - 2026-11-05.xlsx'
    let latestExportStatus: number | null = null
    const verifyNormalExport = async () => {
      const response = await run.request(route, 'POST', '{}')
      latestExportStatus = response.status
      assert.equal(response.status, 200, 'normal saved-handover export must return a real successful HTTP response')
      const file: unknown = await response.json()
      assert.ok(file && typeof file === 'object' && !Array.isArray(file) && 'fileName' in file && 'dataBase64' in file)
      assert.deepEqual(Object.keys(file).sort(), ['dataBase64', 'fileName'])
      assert.equal(file.fileName, expectedName)
      assert.ok(typeof file.dataBase64 === 'string' && file.dataBase64.length > 0)
      const bytes = Buffer.from(file.dataBase64, 'base64')
      assert.ok(bytes.length > 0)
      assert.equal(bytes.toString('base64') === file.dataBase64, true, 'normal export must return canonical workbook bytes')
      const report = new ExcelJS.Workbook()
      await report.xlsx.load(Uint8Array.from(bytes).buffer)
      const sheet = report.getWorksheet('Handover Report')
      assert.ok(sheet)
      assert.equal(sheet.getCell('D6').text, 'Envelope report source')
      assert.equal(sheet.getCell('D7').text, 'QA sender')
      assert.equal(sheet.getCell('D8').text, 'QA receiver')
      assert.equal(sheet.getCell('D9').text, 'Envelope boundary recovery')
      assert.equal(sheet.getCell('G6').text, '2026-11-05')
      let quantityFound = false
      let serialRows = 0
      sheet.eachRow((row) => {
        if (row.getCell(4).text === 'Envelope harness' && row.getCell(5).value === 1) quantityFound = true
        if (row.getCell(6).text === 'ENV-RETURN-01') {
          serialRows++
          assert.equal(row.getCell(12).text, 'Good')
          assert.equal(row.getCell(13).text, 'Return to stock')
        }
      })
      assert.equal(quantityFound, true, 'the reopened report must contain the literal one-unit fixture quantity')
      assert.equal(serialRows, 1)
    }
    await verifyNormalExport()
    assert.deepEqual(await publicState(), before, 'baseline report generation must not change saved inventory')

    // This is valid JSON{}, one actual UTF8 byte above the pinned1MiB limit.
    // No malformed DTO, workbook decoder, identity or nonexistent-ID ambiguity.
    const oversizedBody = '{}' + ' '.repeat(1_048_575)
    assert.equal(Buffer.byteLength(oversizedBody, 'utf8'), 1_048_577)
    assert.deepEqual(JSON.parse(oversizedBody), {})
    type ErrorInfo = { name: string; message: string; code: string | null; causeCode: string | null }
    type Attempt<T> = { ok: true; value: T } | { ok: false; error: ErrorInfo }
    const capture = async <T>(action: () => Promise<T>): Promise<Attempt<T>> => {
      try { return { ok: true, value: await action() } }
      catch (error) {
        const cause = error instanceof Error ? error.cause : undefined
        return { ok: false, error: {
          name: error instanceof Error ? error.name : typeof error,
          message: (error instanceof Error ? error.message : String(error)).split('\n')[0].replaceAll(run.token, '[redacted]').slice(0, 500),
          code: error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : null,
          causeCode: cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' ? cause.code : null
        } }
      }
    }
    const oversized = await capture(() => run.request(route, 'POST', oversizedBody))
    // Keep real response receipt/status separate from any failure to read it.
    const body = oversized.ok ? await capture<unknown>(() => oversized.value.json()) : null
    const afterOversize = await capture(async () => {
      assert.deepEqual(await publicState(), before, 'oversized export must preserve every public inventory and handover record')
    })
    latestExportStatus = null
    const retry = await capture(verifyNormalExport)
    const afterRetry = await capture(async () => {
      assert.deepEqual(await publicState(), before, 'normal recovery export must leave every saved public record unchanged')
    })
    const exactSafeBody = body?.ok === true && body.value !== null && typeof body.value === 'object' &&
      !Array.isArray(body.value) && Object.keys(body.value).length === 1 && 'error' in body.value &&
      body.value.error === 'Inventory request is too large.'
    const describe = <T>(attempt: Attempt<T>) => attempt.ok ? { ok: true } : { ok: false, error: attempt.error }
    console.log(JSON.stringify({ case: 'handover-export-one-MiB-envelope', requestBytes: 1_048_577,
      oversize: { responseReceived: oversized.ok, status: oversized.ok ? oversized.value.status : null,
        transportError: oversized.ok ? null : oversized.error, bodyReadAttempted: body !== null,
        bodyRead: body === null ? null : describe(body), exactSafe413Body: exactSafeBody,
        noStore: oversized.ok ? oversized.value.headers.get('cache-control') === 'no-store' : null },
      publicStateAfterOversize: describe(afterOversize), normalRetry: { ...describe(retry), status: latestExportStatus },
      publicStateAfterRetry: describe(afterRetry) }))
    // Always attempt the available independent state/liveness assertions first.
    // Preserve their failure if present; never manufacture a Response on reset.
    for (const [phase, result] of [['public state after oversize', afterOversize], ['normal export recovery', retry],
      ['public state after retry', afterRetry]] as const) {
      if (!result.ok) assert.fail(`${phase} failed: ${result.error.name}: ${result.error.message}`)
    }
    assert.equal(oversized.ok ? oversized.value.status : null, 413,
      'oversized valid handover export JSON must return an observable HTTP 413 response')
    assert.ok(oversized.ok)
    assert.equal(oversized.value.headers.get('cache-control') === 'no-store', true)
    assert.equal(exactSafeBody, true, 'HTTP413 must expose exactly the static size error without a file DTO or private diagnostics')
  } finally { await run.cleanup() }
})

test('workbook HTTP rejects decoded import bytes above sixty four MiB below the JSON limit and recovers with a readable no-layout workbook', { timeout: 180_000 }, async () => {
  const run = await fixture()
  try {
    const source = await run.create<Project>('/v1/projects', {
      name: 'Byte limit site', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await run.create<Item>('/v1/items', { category: 'Safety', name: 'Byte harness', initialStock: 0 })
    const unit = await run.create<ItemUnitWithDetails>('/v1/item-units', {
      itemId: item.id, serialId: 'BYTE-LIMIT-01', assignedProjectId: source.id, status: 'In Use',
      auditDate: '2026-11-01', remarks: 'Preserve byte-limit fixture', photoEvidenceRef: null
    })
    assert.ok(Number.isSafeInteger(source.id) && source.id > 0)
    const publicState = async () => {
      const [inventory, response] = await Promise.all([run.state(), run.request('/v1/handovers')])
      assert.equal(response.status, 200, 'public handover state must remain readable around import rejection')
      const handovers: Handover[] = await response.json()
      return { ...inventory, handovers }
    }
    const before = await publicState()
    assert.deepEqual(before.projects, [source])
    assert.equal(source.status, 'active')
    assert.equal(source.name, 'Byte limit site')
    assert.equal(before.items.length, 1)
    assert.equal(before.items[0].category, 'Safety')
    assert.equal(before.items[0].name, 'Byte harness')
    assert.equal(before.items[0].initialStock, 1)
    assert.deepEqual(before.units, [unit])
    assert.equal(unit.serialId, 'BYTE-LIMIT-01')
    assert.equal(unit.assignedProjectId, source.id)
    assert.equal(unit.status, 'In Use')
    assert.equal(unit.auditDate, '2026-11-01')
    assert.equal(unit.remarks, 'Preserve byte-limit fixture')
    assert.deepEqual(before.transfers, [])
    assert.deepEqual(before.handovers, [])

    // Cheap genuine decoder/liveness fixture, deliberately without any
    // inventory layout. Do not turn the legacy200/null contract into an error.
    const workbook = utils.book_new()
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['Byte limit recovery cover'], ['No inventory table is present.']
    ]), 'Cover')
    const smallBytes: Buffer = write(workbook, { type: 'buffer', bookType: 'xlsx' })
    const readable = read(smallBytes, { type: 'buffer' })
    assert.deepEqual(readable.SheetNames, ['Cover'])
    assert.deepEqual(utils.sheet_to_json<string[]>(readable.Sheets.Cover, { header: 1, raw: false, defval: '' }), [
      ['Byte limit recovery cover'], ['No inventory table is present.']
    ])
    const smallPayload = JSON.stringify({ fileName: 'Byte limit workbook.xlsx', dataBase64: smallBytes.toString('base64'),
      expectedProjectId: source.id, reconcileOnly: true })
    let latestSmallStatus: number | null = null
    const verifySmallImport = async () => {
      const response = await run.request('/v1/workbooks/import', 'POST', smallPayload)
      latestSmallStatus = response.status
      assert.equal(response.status, 200, 'small readable workbook without inventory layout must remain a successful HTTP import result')
      assert.equal((await response.json()) === null, true, 'small readable no-layout recovery must return literalnull, never a summary or invented input error')
    }
    await verifySmallImport()
    assert.deepEqual(await publicState(), before, 'readable no-layout baseline must not mutate any saved public inventory')

    type ErrorInfo = { name: string; message: string; code: string | null; causeCode: string | null }
    type Attempt<T> = { ok: true; value: T } | { ok: false; error: ErrorInfo }
    const capture = async <T>(action: () => Promise<T>): Promise<Attempt<T>> => {
      try { return { ok: true, value: await action() } }
      catch (error) {
        const cause = error instanceof Error ? error.cause : undefined
        return { ok: false, error: {
          name: error instanceof Error ? error.name : typeof error,
          message: (error instanceof Error ? error.message : String(error)).split('\n')[0].replaceAll(run.token, '[redacted]').slice(0, 500),
          code: error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : null,
          causeCode: cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' ? cause.code : null
        } }
      }
    }
    let oversized: Attempt<Response>
    let base64Characters = 0
    let serializedBytes = 0
    {
      // Allocate only during the released case. This deterministic filler is
      // NOT a readable XLSX; the raw-byte bound must reject it before decoding.
      // All sizes are independent literals, never production limit constants.
      const raw = Buffer.alloc(67_108_865, 0)
      assert.equal(raw.length, 67_108_865)
      const dataBase64 = raw.toString('base64')
      base64Characters = dataBase64.length
      assert.equal(base64Characters, 89_478_488)
      assert.equal(dataBase64.endsWith('='), true)
      const roundTrip = Buffer.from(dataBase64, 'base64')
      assert.equal(roundTrip.length, 67_108_865)
      assert.equal(roundTrip.equals(raw), true, 'canonical external base64 encoding must retain the exact independent raw bytes')
      const payload = JSON.stringify({ fileName: 'Byte limit workbook.xlsx', dataBase64,
        expectedProjectId: source.id, reconcileOnly: true })
      serializedBytes = Buffer.byteLength(payload, 'utf8')
      assert.ok(serializedBytes < 100_663_296, 'the raw-byte boundary fixture must remain strictly below the independent96MiB JSON envelope')
      oversized = await capture(() => run.request('/v1/workbooks/import', 'POST', payload))
    }
    // Large references remain inside the request block. Capture actual
    // response receipt/status separately from body-read and transport errors.
    const body = oversized.ok ? await capture<unknown>(() => oversized.value.json()) : null
    const afterOversize = await capture(async () => {
      assert.deepEqual(await publicState(), before, 'overbound raw workbook bytes must preserve every saved public record')
    })
    latestSmallStatus = null
    const retry = await capture(verifySmallImport)
    const afterRetry = await capture(async () => {
      assert.deepEqual(await publicState(), before, 'small no-layout recovery must leave public inventory and history unchanged')
    })
    const exactSafeBody = body?.ok === true && body.value !== null && typeof body.value === 'object' &&
      !Array.isArray(body.value) && Object.keys(body.value).length === 1 && 'error' in body.value &&
      body.value.error === 'Choose a workbook up to 64 MB.'
    const describe = <T>(attempt: Attempt<T>) => attempt.ok ? { ok: true } : { ok: false, error: attempt.error }
    console.log(JSON.stringify({ case: 'workbook-import-decoded-byte-boundary', rawBytes: 67_108_865,
      base64Characters, serializedBytes, belowJsonEnvelope: serializedBytes < 100_663_296,
      oversizedFillerIsReadableWorkbook: false,
      oversize: { responseReceived: oversized.ok, status: oversized.ok ? oversized.value.status : null,
        transportError: oversized.ok ? null : oversized.error, bodyReadAttempted: body !== null,
        bodyRead: body === null ? null : describe(body), exactSafe413Body: exactSafeBody,
        noStore: oversized.ok ? oversized.value.headers.get('cache-control') === 'no-store' : null },
      publicStateAfterOversize: describe(afterOversize), smallNoLayoutRetry: { ...describe(retry), status: latestSmallStatus },
      publicStateAfterRetry: describe(afterRetry) }))
    for (const [phase, result] of [['public state after raw-byte rejection', afterOversize], ['small no-layout recovery', retry],
      ['public state after recovery', afterRetry]] as const) {
      if (!result.ok) assert.fail(`${phase} failed: ${result.error.name}: ${result.error.message}`)
    }
    assert.equal(oversized.ok ? oversized.value.status : null, 413,
      'decoded workbook bytes above the independent64MiB limit must return an observable HTTP 413 response')
    assert.ok(oversized.ok)
    assert.equal(oversized.value.headers.get('cache-control') === 'no-store', true)
    assert.equal(exactSafeBody, true, 'raw-byte rejection must expose exactly the static64MB error without a summary or private diagnostics')
  } finally { await run.cleanup() }
})
