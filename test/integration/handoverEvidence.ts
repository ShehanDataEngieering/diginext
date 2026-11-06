import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { test } from 'node:test'
import ExcelJS from 'exceljs'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { movementFixtures } from '../support/movementFixtures'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import type { Handover, ItemUnitWithDetails, Project, Item, HandoverInput, WorkbookFile } from '../../src/shared/ipc'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
async function fixture(storageFetch?: typeof globalThis.fetch) {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
  try {
    // Deliberately unsafe defaults confined to this owned schema qualify explicit revocation.
    await database.db.exec('ALTER DEFAULT PRIVILEGES IN SCHEMA "' + database.schema + '" GRANT ALL ON TABLES TO anon, authenticated')
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db, { storageFetch })
    const raw = (path: string, method = 'GET', body?: unknown, auth = token) => fetch(`${service!.url}${path}`, {
      method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const movement = movementFixtures(async () => (await raw('/v1/item-units')).json())
    const request = async (path: string, method = 'GET', body?: unknown) => raw(path, method, await movement.object(path, method, body))
    const create = async <T>(path: string, body: unknown): Promise<T> => { const response = await request(path, 'POST', body); assert.equal(response.status, 201, `fixture ${path}`); return response.json() }
    const read = async <T>(path: string): Promise<T> => { const response = await request(path); assert.equal(response.status, 200); return response.json() }
    const project = await create<Project>('/v1/projects', { name: 'Snapshot source', location: null, updatedBy: null, lastUpdatedDate: null })
    const item = await create<Item>('/v1/items', { category: 'Safety', name: 'Snapshot kit', initialStock: 0 })
    const { reference } = await create<{ reference: string }>('/v1/photos', { extension: '.png', dataBase64: png })
    const unit = await create<ItemUnitWithDetails>('/v1/item-units', { itemId: item.id, serialId: 'SNAP-1', assignedProjectId: project.id, status: 'In Use', auditDate: '2026-10-20', remarks: 'Original remarks', photoEvidenceRef: reference, photoRefs: [reference] })
    const input: HandoverInput = { projectId: project.id, handoverDate: '2026-11-05', handedOverBy: 'Sender', receivedBy: 'Receiver', notes: 'Original notes', signatureRef: null,
      items: [{ itemUnitId: unit.id, action: 'Return to stock', condition: 'Damaged', transferProjectId: null, auditDate: '2026-11-04', remarks: 'Entered remarks' }] }
    const state = async () => ({ units: await read('/v1/item-units'), handovers: await read('/v1/handovers'), projects: await read('/v1/projects'), transfers: await read('/v1/transfers'), history: await read(`/v1/item-units/${unit.id}/history`) })
    const complete = () => request('/v1/handovers', 'POST', input)
    return { database, raw, request, create, read, project, item, reference, unit, input, complete, state, cleanup, movement }
  } catch (error) { await cleanup(); throw error }
}

for (const fault of ['storage unavailable', 'missing bytes', 'late database failure', 'receipt failure'] as const) {
  test(`snapshot completion rolls back all public state for ${fault} then retries the identical request`, { timeout: 90_000 }, async () => {
    let failing = false
    const run = await fixture(async (input, init) => {
      const url = String(input)
      if (failing && (!init?.method || init.method === 'GET') && url.includes('/object/') && (fault === 'storage unavailable' || fault === 'missing bytes')) {
        return fault === 'missing bytes' ? new Response(JSON.stringify({ statusCode: '404', message: 'Object not found' }), { status: 404 }) : new Response('Unavailable', { status: 503 })
      }
      return fetch(input, init)
    })
    try {
      const before = await run.state()
      failing = true
      if (fault === 'late database failure') await run.database.db.exec(`CREATE SEQUENCE evidence_fault_seen; CREATE FUNCTION fail_snapshot_pin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM handover_snapshots) OR NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE from_project_id IS NOT NULL)
          OR NOT EXISTS (SELECT 1 FROM projects WHERE status = 'completed') THEN RAISE EXCEPTION 'Fault seam too early'; END IF;
        PERFORM nextval('evidence_fault_seen'); RAISE EXCEPTION 'Owned late evidence failure'; END $$;
        CREATE TRIGGER fail_snapshot_pin BEFORE INSERT ON handover_snapshot_photos FOR EACH ROW EXECUTE FUNCTION fail_snapshot_pin();`)
      if (fault === 'receipt failure') await run.database.db.exec(`CREATE SEQUENCE evidence_receipt_fault_seen;
        CREATE FUNCTION fail_evidence_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM handover_snapshots) OR NOT EXISTS (SELECT 1 FROM handover_snapshot_photos)
          OR NOT EXISTS (SELECT 1 FROM projects WHERE status = 'completed') THEN RAISE EXCEPTION 'Fault seam too early'; END IF;
        PERFORM nextval('evidence_receipt_fault_seen'); RAISE EXCEPTION 'Owned receipt failure'; END $$;
        CREATE TRIGGER fail_evidence_receipt BEFORE INSERT ON unit_operation_requests FOR EACH ROW WHEN (NEW.operation = 'handovers.create') EXECUTE FUNCTION fail_evidence_receipt();`)
      const failed = await run.complete()
      assert.equal(failed.status, fault === 'missing bytes' ? 409 : 503, 'completion must fail when original evidence cannot be committed')
      if (fault === 'late database failure') assert.equal((await run.database.db.queryOne('SELECT is_called FROM evidence_fault_seen'))?.is_called, true, 'owned late fault must activate after snapshot movement and completed project writes')
      if (fault === 'receipt failure') assert.equal((await run.database.db.queryOne('SELECT is_called FROM evidence_receipt_fault_seen'))?.is_called, true, 'receipt failure must follow actual snapshot and pin writes')
      assert.deepEqual(await run.state(), before, 'failed evidence capture must roll back movement project metadata snapshot and receipt')
      failing = false
      if (fault === 'late database failure') await run.database.db.exec('DROP TRIGGER fail_snapshot_pin ON handover_snapshot_photos')
      if (fault === 'receipt failure') await run.database.db.exec('DROP TRIGGER fail_evidence_receipt ON unit_operation_requests')
      const success = await run.complete()
      assert.equal(success.status, 201, 'identical failed completion request must remain retryable')
      const handover: Handover = await success.json()
      assert.equal(handover.evidence?.state, 'captured')
      const after = await run.state()
      const replay = await run.complete()
      assert.equal(replay.status, 201, 'completion replay must return the original snapshot')
      assert.deepEqual(await replay.json(), handover, 'completion replay must return the original snapshot')
      assert.deepEqual(await run.state(), after, 'completion retry must not append or overwrite historical evidence')
    } finally { await run.cleanup() }
  })
}

test('captured evidence pins private bytes after gallery and unit cleanup and rejects unauthorized history export and deletion', { timeout: 90_000 }, async () => {
  const run = await fixture()
  try {
    const saved = await run.complete(); assert.equal(saved.status, 201)
    const handover: Handover = await saved.json()
    assert.equal(handover.evidence?.units[0].original?.auditDate, '2026-10-20')
    assert.equal(handover.evidence?.units[0].entered?.auditDate, '2026-11-04')
    const unit = await run.read<ItemUnitWithDetails[]>(`/v1/item-units`)
    assert.equal((await run.request(`/v1/item-units/${run.unit.id}`, 'DELETE')).status, 200)
    assert.equal(unit.length, 1)
    assert.equal((await run.request(`/v1/photos/${run.reference}`, 'DELETE')).status, 409, 'snapshot must prevent deletion after the last mutable reference disappears')
    assert.equal((await run.read<string>(`/v1/photos/${run.reference}`)).split(',')[1], png)
    assert.deepEqual(await run.read('/v1/handovers'), [handover])
    assert.deepEqual(await run.read(`/v1/handovers?projectId=${run.project.id}`), [handover])
    for (const auth of ['', 'invalid-token']) {
      for (const [path, method, body] of [['/v1/handovers', 'GET', undefined], ['/v1/handovers', 'POST', run.input], [`/v1/workbooks/handovers/${handover.id}`, 'POST', {}], [`/v1/photos/${run.reference}`, 'GET', undefined], [`/v1/photos/${run.reference}`, 'DELETE', undefined]] as const) {
        assert.equal((await run.raw(path, method, body, auth)).status, 401, 'unauthorized evidence access must be denied')
      }
    }
    const response = await run.request(`/v1/workbooks/handovers/${handover.id}`, 'POST', {})
    assert.equal(response.status, 200)
    const file: WorkbookFile = await response.json()
    const book = new ExcelJS.Workbook(); await book.xlsx.load(Buffer.from(file.dataBase64, 'base64') as never)
    assert.ok(book.model.media.some((m) => m.buffer && Buffer.from(m.buffer).toString('base64') === png), 'saved historical export must contain the original bytes after cleanup')
    assert.equal(book.getWorksheet('Handover Report')!.getCell('H12').text, '2026-10-20')
  } finally { await run.cleanup() }
})

test('legacy handovers disclose recovered current facts without creating or backdating original evidence', { timeout: 90_000 }, async () => {
  const run = await fixture()
  try {
    // A literal old-format record, deliberately without any completion snapshot.
    const row = await run.database.db.queryOne(`INSERT INTO handovers(project_id, handover_date, notes) VALUES (?, '2020-01-02', 'Legacy recorded notes') RETURNING id`, [run.project.id])
    await run.database.db.query('INSERT INTO handover_items(handover_id,item_unit_id,condition,action) VALUES (?, ?, ?, ?)', [row!.id, run.unit.id, 'Good', 'Return to stock'])
    const handovers = await run.read<Handover[]>('/v1/handovers')
    const legacy = handovers[0]
    assert.equal(legacy.handoverDate, '2020-01-02')
    assert.equal(legacy.evidence?.state, 'legacy', 'legacy current data must never masquerade as an original capture')
    assert.equal(legacy.evidence.capturedAt, null)
    assert.equal(legacy.evidence.units[0].original, null)
    assert.equal(legacy.evidence.units[0].recovered?.auditDate, '2026-10-20')
    const response = await run.request(`/v1/workbooks/handovers/${legacy.id}`, 'POST', {})
    assert.equal(response.status, 200)
    const file: WorkbookFile = await response.json()
    const book = new ExcelJS.Workbook(); await book.xlsx.load(Buffer.from(file.dataBase64, 'base64') as never)
    assert.match(book.getWorksheet('Evidence provenance')!.getCell('A1').text, /Legacy: original evidence unavailable/)
    assert.equal(book.getWorksheet('Evidence provenance')!.getCell('B2').text, 'Unavailable')
    assert.equal(book.getWorksheet('Handover Report')!.getCell('H12').text, '2026-10-20', 'legacy export can recover current data only with explicit provenance')
    assert.deepEqual(await run.read('/v1/handovers'), handovers, 'legacy export must not lazily manufacture a snapshot')
  } finally { await run.cleanup() }
})

for (const winner of ['cleanup'] as const) {
  test(`real ${winner}-first interleaving cannot leave a completed snapshot pointing to deleted bytes`, { timeout: 90_000 }, async () => {
    let release!: () => void; let reached!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const atGate = new Promise<void>((resolve) => { reached = resolve })
    let block = false
    const run = await fixture(async (input, init) => {
      const url = String(input)
      if (block && init?.method === 'DELETE' && url.includes('/object/')) { reached(); await gate }
      return fetch(input, init)
    })
    let pending: Promise<Response> | undefined
    try {
      const orphan = await run.create<{ reference: string }>('/v1/photos', { extension: '.png', dataBase64: png })
      run.input.signatureRef = orphan.reference
      block = true
      pending = run.request(`/v1/photos/${orphan.reference}`, 'DELETE')
      await Promise.race([atGate, new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('Storage gate not reached')), 15_000); timer.unref() })])
      if (winner === 'cleanup') {
        assert.equal((await run.complete()).status, 409, 'cleanup reservation must reject completion before creating evidence')
        assert.deepEqual(await run.read('/v1/handovers'), [])
        release(); assert.equal((await pending).status, 200)
        assert.equal(await run.read(`/v1/photos/${orphan.reference}`), null)

      }
    } finally { release(); await pending?.catch(() => undefined); await run.cleanup() }
  })
}

test('migration8 protects snapshot rows and references from direct client grants and completed evidence cannot be overwritten', { timeout: 90_000 }, async () => {
  const run = await fixture()
  try {
    const response = await run.complete(); assert.equal(response.status, 201)
    const saved: Handover = await response.json()
    await run.database.db.exec(`GRANT USAGE ON SCHEMA "${run.database.schema}" TO anon, authenticated;
      CREATE TABLE evidence_acl_control(value INTEGER); INSERT INTO evidence_acl_control VALUES (1);
      GRANT SELECT ON evidence_acl_control TO anon, authenticated;`)
    for (const table of ['handover_snapshots', 'handover_snapshot_photos']) {
      const policy = await run.database.db.queryOne('SELECT relrowsecurity FROM pg_class WHERE oid = ?::regclass', [table])
      assert.equal(policy?.relrowsecurity, true, 'new evidence tables require deliberate RLS')
      await assert.rejects(run.database.db.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE authenticated')
        assert.equal((await tx.queryOne('SELECT value FROM evidence_acl_control'))?.value, 1, 'owned schema client positive control must work')
        await tx.query(`SELECT * FROM ${table}`)
      }), /permission denied/, 'direct client ACL must deny snapshot reads')
      await run.database.db.exec(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO anon, authenticated;
        CREATE POLICY owned_test_permissive ON ${table} FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);`)
      for (const role of ['anon', 'authenticated']) await run.database.db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE ${role}`)
        assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows, [], 'restrictive service policy must deny despite permissive grants')
        assert.equal((await tx.query(`DELETE FROM ${table}`)).rowCount, 0)
      })
      await assert.rejects(run.database.db.query(`DELETE FROM ${table} WHERE handover_id = ?`, [saved.id]), /immutable/, 'trusted cleanup cannot erase completed evidence')
    }
    await assert.rejects(run.database.db.query('UPDATE handover_snapshots SET payload = ?::jsonb WHERE handover_id = ?', ['{}', saved.id]), /immutable/, 'completed snapshots must reject overwrite')
    assert.deepEqual(await run.read('/v1/handovers'), [saved])
  } finally { await run.cleanup() }
})

test('slow original-byte validation leaves unrelated equipment movements free to commit', { timeout: 90_000 }, async () => {
  let release!: () => void; let reached!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const atGate = new Promise<void>((resolve) => { reached = resolve })
  let block = false
  const run = await fixture(async (input, init) => {
    if (block && (!init?.method || init.method === 'GET') && String(input).includes('/object/')) { reached(); await gate }
    return fetch(input, init)
  })
  let completing: Promise<Response> | undefined
  try {
    const other = await run.create<Project>('/v1/projects', { name: 'Unrelated site', location: null, updatedBy: null, lastUpdatedDate: null })
    block = true
    completing = run.complete()
    await Promise.race([atGate, new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('Validation gate not reached')), 15_000); timer.unref() })])
    const creating = run.request('/v1/item-units', 'POST', { itemId: run.item.id, serialId: 'UNRELATED-1', assignedProjectId: other.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null })
    const outcome = await Promise.race([creating, new Promise<'blocked'>((resolve) => { const timer = setTimeout(() => resolve('blocked'), 3000); timer.unref() })])
    assert.notEqual(outcome, 'blocked', 'Storage validation must not hold the global equipment movement lock')
    assert.equal((outcome as Response).status, 201)
    release(); assert.equal((await completing).status, 201)
    assert.equal((await creating).status, 201)
  } finally { release(); await completing?.catch(() => undefined); await run.cleanup() }
})


test('real completion-first interleaving cannot leave a completed snapshot pointing to deleted bytes', { timeout: 90_000 }, async () => {
  const run = await fixture()
  const control = new PostgresAdapter(run.database.connectionString, { schema: run.database.schema, maxConnections: 1 })
  const gateClass = randomInt(1, 2_000_000_000), gateKey = randomInt(1, 2_000_000_000)
  let completion: Promise<Response> | undefined, deletion: Promise<Response> | undefined
  try {
    const orphan = await run.create<{ reference: string }>('/v1/photos', { extension: '.png', dataBase64: png })
    run.input.signatureRef = orphan.reference
    await run.database.db.exec(`CREATE FUNCTION hold_evidence_pin() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(${gateClass}, ${gateKey}); RETURN NEW; END $$;
      CREATE TRIGGER hold_evidence_pin BEFORE INSERT ON handover_snapshot_photos FOR EACH ROW EXECUTE FUNCTION hold_evidence_pin();`)
    await control.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(?, ?)', [gateClass, gateKey])
      completion = run.complete()
      const deadline = Date.now() + 15_000
      let writer: number | undefined
      while (!writer) {
        const waiting = await tx.queryOne("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND classid = ? AND objid = ? AND NOT granted", [gateClass, gateKey])
        if (waiting) writer = Number(waiting.pid)
        else { assert.ok(Date.now() < deadline, 'completion must reach the owned pin gate'); await delay(25) }
      }
      deletion = run.request(`/v1/photos/${orphan.reference}`, 'DELETE')
      let waiting = false
      while (!waiting) {
        waiting = !!await tx.queryOne(`SELECT 1 FROM pg_locks waiter JOIN pg_locks holder
          ON waiter.locktype = holder.locktype AND waiter.database = holder.database AND waiter.classid = holder.classid
          AND waiter.objid = holder.objid AND waiter.objsubid = holder.objsubid
          WHERE holder.pid = ? AND holder.granted AND NOT waiter.granted`, [writer])
        if (!waiting) { assert.ok(Date.now() < deadline, 'cleanup must actually contend on completion reference locks'); await delay(25) }
      }
    })
    assert.equal((await completion!).status, 201)
    assert.equal((await deletion!).status, 409, 'committing completion must protect the original object from concurrent cleanup')
    assert.equal((await run.read<string>(`/v1/photos/${orphan.reference}`)).split(',')[1], png)
  } finally { await completion?.catch(() => undefined); await deletion?.catch(() => undefined); await control.close(); await run.cleanup() }
})

test('gallery changes during original-byte validation require refreshed evidence before completion', { timeout: 90_000 }, async () => {
  let release!: () => void, reached!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  const atGate = new Promise<void>((resolve) => { reached = resolve })
  let block = false
  const run = await fixture(async (input, init) => {
    if (block && (!init?.method || init.method === 'GET') && String(input).includes('/object/')) { reached(); await gate }
    return fetch(input, init)
  })
  let completing: Promise<Response> | undefined
  try {
    const replacement = await run.create<{ reference: string }>('/v1/photos', { extension: '.png', dataBase64: png })
    block = true; completing = run.complete()
    await Promise.race([atGate, new Promise<never>((_, reject) => { const timer = setTimeout(() => reject(new Error('Validation gate not reached')), 15_000); timer.unref() })])
    assert.equal((await run.request(`/v1/item-units/${run.unit.id}`, 'PUT', { itemId: run.item.id, serialId: run.unit.serialId,
      assignedProjectId: run.project.id, status: 'In Use', auditDate: run.unit.auditDate, remarks: 'Changed before completion',
      photoEvidenceRef: replacement.reference, photoRefs: [replacement.reference] })).status, 200)
    release(); assert.equal((await completing).status, 409, 'locked capture must reject newly unverified gallery references')
    assert.deepEqual(await run.read('/v1/handovers'), [])
    block = false
    const saved = await run.complete(); assert.equal(saved.status, 201)
    const handover: Handover = await saved.json()
    assert.deepEqual(handover.evidence?.units[0].original?.photoRefs, [replacement.reference])
  } finally { release(); await completing?.catch(() => undefined); await run.cleanup() }
})
