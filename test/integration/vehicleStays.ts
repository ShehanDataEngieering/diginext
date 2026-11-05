import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import type { VehicleHistory, VehicleMoveInput } from '../../src/shared/ipc'

async function fixture(now?: () => number) {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
  try {
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db, { now })
    const request = (path: string, method = 'GET', body?: unknown, auth: string = `Bearer ${token}`) => fetch(`${service!.url}${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: auth }, body: body === undefined ? undefined : JSON.stringify(body)
    })
    const json = async (path: string, method = 'GET', body?: unknown) => { const r = await request(path, method, body); assert.ok(r.ok, `${method} ${path}: ${r.status}`); return r.json() }
    const a = await json('/v1/projects', 'POST', { name: 'Project A', location: null, updatedBy: null, lastUpdatedDate: null })
    const b = await json('/v1/projects', 'POST', { name: 'Project B', location: null, updatedBy: null, lastUpdatedDate: null })
    const vehicle = await json('/v1/vehicles', 'POST', { registrationNumber: 'HTTP 15', vehicleType: 'Van', owner: 'Diginext' })
    const path = `/v1/vehicles/${vehicle.id}`
    const move = (revision: number, from: number | null, to: number | null, date: string, order: number, km: string, reason = ''): VehicleMoveInput => ({
      requestId: randomUUID(), expectedRevision: revision, fromProjectId: from, toProjectId: to, eventDate: date,
      eventOrder: order, odometerKm: km, assignedBy: { kind: 'name', name: 'Responsible person' }, reason
    })
    return { database, account, a, b, vehicle, path, move, request, json, cleanup }
  } catch (e) { await cleanup(); throw e }
}

test('vehicle transfer return and audited correction preserve calendar stays readings and originals', { timeout: 90_000 }, async () => {
  const f = await fixture()
  try {
    let h: VehicleHistory = await f.json(`${f.path}/movements`, 'POST', f.move(0, null, f.a.id, '2026-11-02', 1, '12345.67890123456789'))
    const first = h.movements[0]
    h = await f.json(`${f.path}/movements`, 'POST', f.move(1, f.a.id, f.b.id, '2026-11-03', 1, '12346'))
    h = await f.json(`${f.path}/movements`, 'POST', f.move(2, f.b.id, null, '2026-11-03', 2, '12347'))
    assert.deepEqual(h.stays.map((s) => s.days), [1, 0], 'Monday Tuesday is one day and same-day is zero')
    assert.equal(h.stays[0].arrival.odometerKm, '12345.67890123456789', 'displayed km must preserve original decimal text')
    assert.equal(h.currentProjectId, null, 'return must clear the current assignment')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', f.move(3, null, f.a.id, '2026-11-03', 2, '12348'))).status, 409, 'duplicate same-day event order must be rejected')
    const conflict = f.move(3, null, f.a.id, '2026-11-03', 1, '12348', 'Typed reason cannot fix overlap')
    const rejected = await f.request(`${f.path}/movements`, 'POST', conflict)
    assert.equal(rejected.status, 409, 'conflicting history must require a saved correction before movement')
    assert.match((await rejected.json()).error, /audited correction/)
    const correction = { requestId: randomUUID(), expectedRevision: 3, movementId: first.id,
      replacement: { ...first, eventDate: '2026-11-01' }, reason: 'Original arrival date was entered incorrectly' }
    const corrected = await f.request(`${f.path}/corrections`, 'POST', correction)
    assert.equal(corrected.status, 200, 'an audited correction must be a real saved application operation')
    h = await corrected.json()
    assert.deepEqual(h.stays.map((s) => s.days), [2, 0], 'correction must update only the explicitly corrected event')
    assert.equal(h.originalMovements[0].eventDate, '2026-11-02', 'correction must retain the original event')
    assert.equal(h.corrections[0].reason, correction.reason, 'correction audit must preserve its reason')
  } finally { await f.cleanup() }
})

test('legacy unknown start keeps unknown days and incomplete totals across repeated visits', { timeout: 90_000 }, async () => {
  const f = await fixture()
  try {
    const unknown = { ...f.move(0, null, f.a.id, '2026-11-01', 1, '100', 'Legacy assignment: reliable start date unavailable'), eventDate: null }
    const response = await f.request(`${f.path}/movements`, 'POST', unknown)
    assert.equal(response.status, 200, 'legacy unknown assignment must be recorded without inventing a date')
    let h: VehicleHistory = await response.json()
    assert.equal(h.stays[0].days, null, 'unknown stay days must remain unknown')
    await f.json(`${f.path}/movements`, 'POST', f.move(1, f.a.id, null, '2026-11-02', 1, '101'))
    await f.json(`${f.path}/movements`, 'POST', f.move(2, null, f.a.id, '2026-11-02', 2, '102'))
    h = await f.json(`${f.path}/movements`, 'POST', f.move(3, f.a.id, null, '2026-11-03', 1, '103'))
    assert.deepEqual(h.stays.map((s) => s.days), [null, 1], 'repeated visits must remain separate known and unknown stays')
    assert.deepEqual(h.totals, [{ projectId: f.a.id, projectName: 'Project A', knownDays: 1, incomplete: true }], 'unknown stays must label known-day totals incomplete')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', { ...unknown, requestId: randomUUID(), expectedRevision: 4 })).status, 409,
      'unknown starts may only initialize legacy history')
  } finally { await f.cleanup() }
})

test('Assigned By account is verified and snapshotted separately from authenticated entry actor', { timeout: 90_000 }, async () => {
  const f = await fixture()
  const responsible = await createTestAccount()
  try {
    const input = { ...f.move(0, null, f.a.id, '2026-11-02', 1, '500'), assignedBy: { kind: 'account', accountId: responsible.id, name: 'Caller supplied fake name' } }
    const response = await f.request(`${f.path}/movements`, 'POST', { ...input, entryActor: 'Forged entry actor', entryTime: '2001-01-01' })
    assert.equal(response.status, 200, 'existing staff account must be accepted as Assigned By')
    const h: VehicleHistory = await response.json()
    assert.equal(h.movements[0].assignedBy.name, responsible.email, 'account snapshot must come from the trusted provider')
    assert.equal(h.movements[0].entryActor, f.account.email, 'entry actor must come from verified bearer identity')
    assert.notEqual(h.movements[0].entryTime.slice(0, 10), '2001-01-01', 'entry time must be trusted and separate from event date')
    const invalid = { ...f.move(1, f.a.id, null, '2026-11-03', 1, '501'), assignedBy: { kind: 'account', accountId: '00000000-0000-0000-0000-000000000000', name: 'Unverified' } }
    assert.equal((await f.request(`${f.path}/movements`, 'POST', invalid)).status, 400, 'nonexistent account must not become Assigned By')
    await responsible.cleanup()
    assert.equal((await f.request(`${f.path}/movements`, 'POST', input)).status, 200, 'an exact saved retry must survive later account deletion')
    const persisted: VehicleHistory = await f.json(`${f.path}/history`)
    assert.equal(persisted.movements[0].assignedBy.name, responsible.email, 'responsible account snapshot must survive account deletion')
  } finally { await responsible.cleanup(); await f.cleanup() }
})


test('ongoing Project Days follow Stockholm civil today across midnight and DST independent of device timezone', { timeout: 90_000 }, async () => {
  let instant = Date.parse('2026-11-02T23:30:00Z')
  const f = await fixture(() => instant)
  try {
    let h: VehicleHistory = await f.json(`${f.path}/movements`, 'POST', f.move(0, null, f.a.id, '2026-11-02', 1, '10'))
    assert.equal(h.today, '2026-11-03', 'today must use Stockholm civil date at UTC midnight boundary')
    assert.equal(h.stays[0].days, 1, 'ongoing stay must count to Stockholm today')
    instant = Date.parse('2026-11-03T23:30:00Z')
    h = await f.json(`${f.path}/history`)
    assert.equal(h.stays[0].days, 2, 'ongoing days must refresh when Stockholm today changes')
    const v = await f.json('/v1/vehicles', 'POST', { registrationNumber: 'DST 15', vehicleType: 'Van', owner: 'Diginext' })
    instant = Date.parse('2026-03-29T22:30:00Z')
    const dst: VehicleHistory = await f.json(`/v1/vehicles/${v.id}/movements`, 'POST', f.move(0, null, f.a.id, '2026-03-29', 1, '1'))
    assert.equal(dst.stays[0].days, 1, 'spring DST calendar day must not use elapsed 24 hours')
  } finally { await f.cleanup() }
})

test('movement requests enforce authentication exact retries stale source concurrency rollback and lower-reading reasons', { timeout: 120_000 }, async () => {
  const f = await fixture()
  try {
    const input = f.move(0, null, f.a.id, '2026-11-02', 1, '100.00000000000000001')
    for (const path of [`${f.path}/history`, `/v1/projects/${f.a.id}/vehicles`, `${f.path}/movements`, `${f.path}/corrections`]) {
      const post = /movements|corrections/.test(path)
      const body = path.endsWith('corrections') ? { requestId: randomUUID(), expectedRevision: 0, movementId: 1, replacement: null, reason: 'Unauthorized' } : input
      for (const auth of ['', 'Bearer synthetic-forged-identity']) assert.equal((await f.request(path, post ? 'POST' : 'GET', post ? body : undefined, auth)).status, 401,
        'all vehicle stay operations must reject unverified identity')
    }
    await f.database.db.exec("ALTER TABLE vehicles ADD CONSTRAINT controlled_move_failure CHECK (movement_revision = 0)")
    const failed = await f.request(`${f.path}/movements`, 'POST', { ...input, reason: 'Controlled failure' })
    assert.equal(failed.status, 503, 'failed movement persistence must not report success')
    assert.doesNotMatch(JSON.stringify(await failed.json()), /controlled_move_failure|INSERT|postgres/)
    let h: VehicleHistory = await f.json(`${f.path}/history`)
    assert.equal(h.revision, 0, 'failed persistence must leave revision and history unchanged')
    assert.deepEqual(h.movements, [], 'failed persistence must leave no partial movement')
    await f.database.db.exec('ALTER TABLE vehicles DROP CONSTRAINT controlled_move_failure')
    h = await f.json(`${f.path}/movements`, 'POST', input)
    const retried = await f.request(`${f.path}/movements`, 'POST', input)
    assert.equal(retried.status, 200, 'exact retry must succeed even after the vehicle revision changes')
    const again: VehicleHistory = await retried.json()
    assert.equal(again.movements.length, 1, 'exact retry must create one logical move')
    assert.equal(again.revision, 1, 'exact retry must not increment revision')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', { ...input, odometerKm: '101' })).status, 409, 'request ID reuse with changed details must fail')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', f.move(0, f.a.id, null, '2026-11-03', 1, '101'))).status, 409, 'stale revision must fail even when source still matches')
    const lower = f.move(1, f.a.id, null, '2026-11-03', 1, '100.00000000000000000')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', lower)).status, 400, 'even a tiny lower reading must require a reason')
    const transfer = f.move(1, f.a.id, f.b.id, '2026-11-03', 1, '101')
    const returned = { ...lower, reason: 'Meter corrected after inspection' }
    await f.database.db.exec(`CREATE FUNCTION widen_vehicle_move() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1); RETURN NEW; END $$`)
    await f.database.db.exec('CREATE TRIGGER widen_move BEFORE INSERT ON vehicle_movements FOR EACH ROW EXECUTE FUNCTION widen_vehicle_move()')
    const outcomes = await Promise.all([f.request(`${f.path}/movements`, 'POST', transfer), f.request(`${f.path}/movements`, 'POST', returned)])
    assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409], 'concurrent source moves must have exactly one winner')
    h = await f.json(`${f.path}/history`)
    assert.equal(h.revision, 2, 'concurrent loser must not change revision')
    assert.equal(h.movements.length, 2, 'concurrent loser must not append history')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', f.move(2, f.a.id, null, '2026-11-04', 1, '102'))).status, 409, 'stale source must fail even with current revision')
    const projectRows: VehicleHistory[] = await f.json(`/v1/projects/${f.a.id}/vehicles`)
    assert.equal(projectRows[0].stays[0].arrival.odometerKm, input.odometerKm, 'project history must retain departure and original readings after vehicle leaves')
    await f.json(`/v1/projects/${f.b.id}/status`, 'PATCH', { status: 'completed' })
    const unchanged: VehicleHistory = await f.json(`${f.path}/history`)
    assert.equal(unchanged.revision, h.revision, 'project archive must not invent a vehicle return')
    assert.equal(unchanged.currentProjectId, h.currentProjectId, 'project archive must preserve actual vehicle assignment')
    const invalid = await f.request(`${f.path}/movements`, 'POST', f.move(2, h.currentProjectId, h.currentProjectId === null ? f.b.id : null, '2026-02-30', 1, '103'))
    assert.equal(invalid.status, 400, 'invalid civil dates must not normalize into another day')
  } finally { await f.cleanup() }
})

test('conflicting backdate saves only after explicit correction and corrections are atomic audited and idempotent', { timeout: 120_000 }, async () => {
  const f = await fixture()
  try {
    await f.json(`${f.path}/movements`, 'POST', f.move(0, null, f.a.id, '2026-11-02', 1, '10'))
    let h: VehicleHistory = await f.json(`${f.path}/movements`, 'POST', f.move(1, f.a.id, f.b.id, '2026-11-04', 3, '20'))
    const conflict = f.move(2, f.b.id, f.a.id, '2026-11-03', 2, '30', 'Late entry')
    assert.equal((await f.request(`${f.path}/movements`, 'POST', conflict)).status, 409, 'conflicting move must fail before correction despite typed reason')
    const original = h.movements[1]
    const correction = { requestId: randomUUID(), expectedRevision: 2, movementId: original.id, replacement: { ...original, eventDate: '2026-11-03', eventOrder: 1 }, reason: 'Departure recorded on wrong date and order' }
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, replacement: { ...original, toProjectId: 2147483647 } })).status, 400, 'correction destination must be an existing project')
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, reason: '' })).status, 400, 'correction must require audit reason')
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, replacement: { ...original, eventDate: '2026-11-01' } })).status, 409, 'correction must reject broken chronological source chain')
    await f.database.db.exec("ALTER TABLE vehicles ADD CONSTRAINT controlled_correction_failure CHECK (movement_revision <= 2)")
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, reason: 'Controlled correction failure' })).status, 503, 'failed correction persistence must not fabricate success')
    assert.equal((await f.json(`${f.path}/history`)).revision, 2, 'failed correction must roll back revision and history')
    assert.equal((await f.json(`${f.path}/history`)).corrections.length, 0, 'failed correction must leave no partial audit record')
    await f.database.db.exec('ALTER TABLE vehicles DROP CONSTRAINT controlled_correction_failure')
    h = await f.json(`${f.path}/corrections`, 'POST', correction)
    assert.equal(h.originalMovements[1].eventDate, '2026-11-04', 'audit must preserve original event date')
    assert.equal(h.movements[1].eventOrder, 1, 'explicit event order must change independently of original entry timestamp')
    assert.equal(h.movements[1].entryTime, original.entryTime, 'event order must not be derived from entry time')
    const retried = await f.request(`${f.path}/corrections`, 'POST', correction)
    assert.equal(retried.status, 200, 'exact correction retry must succeed after revision changes')
    assert.equal((await retried.json()).corrections.length, 1, 'correction retry must not duplicate audit records')
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, reason: 'Changed reason' })).status, 409, 'correction request ID cannot be reused with changed details')
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', { ...correction, requestId: randomUUID() })).status, 409, 'stale correction must fail')
    h = await f.json(`${f.path}/movements`, 'POST', { ...conflict, expectedRevision: 3 })
    assert.deepEqual(h.stays.slice(0, 2).map((s) => s.days), [1, 0], 'resolved backdate must preserve separate stays and same-day zero')
    assert.equal(h.currentProjectId, f.a.id, 'resolved backdate must save the actual current project')
    assert.equal(h.stays.length, 3, 'return visit must remain a separate stay')
    const last = h.movements.at(-1)!
    h = await f.json(`${f.path}/corrections`, 'POST', { requestId: randomUUID(), expectedRevision: 4, movementId: last.id, replacement: null, reason: 'Wrong onward handover was entered' })
    assert.equal(h.currentProjectId, f.b.id, 'explicit void correction must restore previous actual assignment')
    assert.equal(h.originalMovements.length, 3, 'void must preserve all original records')
    assert.equal(h.corrections.length, 2, 'void must add an audit correction')
  } finally { await f.cleanup() }
})


test('migration five protects private vehicle movement tables and sequences on upgrade and restart', { timeout: 90_000 }, async () => {
  const f = await fixture()
  try {
    for (const table of ['vehicle_movements', 'vehicle_movement_corrections']) {
      const state = await f.database.db.queryOne('SELECT relrowsecurity FROM pg_class WHERE oid = ?::regclass', [`${f.database.schema}.${table}`])
      assert.equal(state?.relrowsecurity, true, 'new private movement tables must enable RLS')
      for (const role of ['anon', 'authenticated']) {
        const access = await f.database.db.queryOne(`SELECT has_table_privilege(?, ?, 'SELECT,INSERT,UPDATE,DELETE') AS table_access,
          has_sequence_privilege(?, ?, 'USAGE,SELECT,UPDATE') AS sequence_access`, [role, `${f.database.schema}.${table}`, role, `${f.database.schema}.${table}_id_seq`])
        assert.equal(access?.table_access, false, 'client roles must have no direct movement table grants')
        assert.equal(access?.sequence_access, false, 'client roles must have no movement sequence grants')
      }
    }
    await upgradePostgresDatabase(f.database.db)
    assert.equal((await f.json(`${f.path}/history`)).revision, 0, 'restart must preserve migrated empty vehicle history')
  } finally { await f.cleanup() }
})

test('project vehicle view completes while an unrelated vehicle is locked for another movement', { timeout: 90_000 }, async () => {
  const f = await fixture()
  let release!: () => void
  let locked!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  const ready = new Promise<void>((resolve) => { locked = resolve })
  let transaction: Promise<void> | undefined
  try {
    await f.json(`${f.path}/movements`, 'POST', f.move(0, null, f.a.id, '2026-11-02', 1, '10'))
    const unrelated = await f.json('/v1/vehicles', 'POST', { registrationNumber: 'UNRELATED 15', vehicleType: 'Van', owner: 'Diginext' })
    transaction = f.database.db.transaction(async (tx) => {
      await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [unrelated.id])
      locked(); await held
    })
    await ready
    const request = f.request(`/v1/projects/${f.a.id}/vehicles`)
    let timer: NodeJS.Timeout | undefined
    const completedWithoutUnlock = await Promise.race([request.then(() => true), new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), 5_000) })])
    if (timer) clearTimeout(timer)
    release(); await transaction
    const result: VehicleHistory[] = await (await request).json()
    assert.equal(completedWithoutUnlock, true, 'project view must not wait for a vehicle with no stays at that project')
    assert.deepEqual(result.map((h) => h.vehicle.id), [f.vehicle.id], 'project view must load only relevant vehicle stays')
    const first = result[0].movements[0]
    await f.json(`${f.path}/corrections`, 'POST', { requestId: randomUUID(), expectedRevision: 1, movementId: first.id,
      replacement: { ...first, toProjectId: f.b.id }, reason: 'Original destination was entered incorrectly' })
    const corrected: VehicleHistory[] = await f.json(`/v1/projects/${f.b.id}/vehicles`)
    assert.deepEqual(corrected.map((h) => h.currentProjectId), [f.b.id], 'project view must include destinations introduced by audited corrections')
    assert.deepEqual(await f.json(`/v1/projects/${f.a.id}/vehicles`), [], 'project view must exclude stays removed by correction')
  } finally { release(); await transaction; await f.cleanup() }
})
