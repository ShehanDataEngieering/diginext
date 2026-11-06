import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import type { MaintenanceHistory, Vehicle } from '../../src/shared/ipc'
import { maintenanceFixture, billInput } from '../support/maintenance'

const van = { registrationNumber: 'BILL17', vehicleType: 'Van', owner: 'Diginext' }

test('maintenance create retries and concurrent duplicates count one vehicle-owned invoice', { timeout: 90000 }, async () => {
  const r = await maintenanceFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles', van), path = `/v1/vehicles/${v.id}/maintenance`
    const input = billInput()
    const responses = await Promise.all([r.request(path, 'POST', input), r.request(path, 'POST', input)])
    assert.deepEqual(responses.map(x => x.status), [201, 201], 'concurrent bill retries must return one logical save')
    const first: MaintenanceHistory = await responses[0].json()
    assert.deepEqual(await responses[1].json(), first, 'replay must preserve original actor and timestamp')
    assert.equal((await r.request(path, 'POST', { ...input, invoiceTotal: '500' })).status, 409, 'request identity reuse must reject changed invoice facts')
    assert.equal(first.bills.length, 1)
    assert.equal(first.lifetimeTotal, '1250.00', 'VAT inclusive invoice must not be reduced or duplicated')
    await r.create(path, billInput({ invoiceTotal: '750' }))
    const h = await r.read<MaintenanceHistory>(path)
    assert.equal(h.lifetimeTotal, '2000.00', 'both VAT inclusive bills must count exactly once')
    assert.deepEqual(h.years, [{ year: '2025', total: '2000.00' }], 'bill date determines the year rather than entry time')
  } finally { await r.cleanup() }
})

test('maintenance exact decimal amounts civil bill years and SEK-only validation', { timeout: 90000 }, async () => {
  const r = await maintenanceFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles', van), path = `/v1/vehicles/${v.id}/maintenance`
    for (const change of [{ currency: 'EUR' }, { currency: 'sek' }, { invoiceTotal: 12.5 }, { invoiceTotal: '1.001' }, { invoiceTotal: '1e3' }, { invoiceTotal: '-1' }, { invoiceTotal: '0' }, { invoiceTotal: 'NaN' }, { invoiceTotal: '10000000000000000' }, { invoiceTotal: '1,250' }, { maintenanceDate: '2025-02-29' }, { maintenanceDate: '2024-02-30' }, { maintenanceDate: '2025-1-01' }, { maintenanceDate: '0000-01-01' }, { maintenanceDate: '' }, { description: '   ' }]) {
      assert.equal((await r.request(path, 'POST', billInput(change))).status, 400, 'invalid currency date or amount must be refused without rounding')
    }
    assert.equal((await r.read<MaintenanceHistory>(path)).bills.length, 0)
    await r.create(path, billInput({ invoiceTotal: '9999999999999999.99', maintenanceDate: '2024-02-29' }))
    await r.create(path, billInput({ invoiceTotal: '0.01', maintenanceDate: '2024-12-31' }))
    await r.create(path, billInput({ invoiceTotal: '0.10', maintenanceDate: '2025-01-01' }))
    await r.create(path, billInput({ invoiceTotal: '0.20', maintenanceDate: '2025-01-01' }))
    const h = await r.read<MaintenanceHistory>(path)
    assert.equal(h.lifetimeTotal, '10000000000000000.30', 'precise totals must not lose a cent beyond safe integer range')
    assert.deepEqual(h.years, [{ year: '2025', total: '0.30' }, { year: '2024', total: '10000000000000000.00' }], 'calendar years use exact bill dates including leap days and year boundaries')
    assert.deepEqual(h.bills.map(b => b.invoiceTotal), ['9999999999999999.99', '0.01', '0.10', '0.20'])
  } finally { await r.cleanup() }
})

test('maintenance edits require reasons preserve full audit verified actors and serialize conflicts', { timeout: 90000 }, async () => {
  const r = await maintenanceFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles', van), path = `/v1/vehicles/${v.id}/maintenance`
    const h = await r.create<MaintenanceHistory>(path, billInput({ entryActor: 'forged@example.com', entryTime: '1900-01-01' }))
    const b = h.bills[0], editPath = `${path}/${b.id}/edits`
    assert.equal(b.original.entryActor, r.account.email, 'bill actor must come from independently verified identity')
    assert.ok(Date.parse(b.entryTime) > Date.now() - 60000)
    const input = { ...billInput({ description: 'Corrected', invoiceTotal: '750', maintenanceDate: '2024-12-31' }), expectedRevision: 0, reason: '' }
    assert.equal((await r.request(editPath, 'POST', input)).status, 400, 'edit requires a nonblank correction reason')
    input.reason = 'Checked invoice'
    const outcomes = await Promise.all([r.request(editPath, 'POST', input), r.request(editPath, 'POST', input)])
    assert.deepEqual(outcomes.map(x => x.status), [201, 201], 'concurrent edit replay must append only one audit version')
    assert.equal((await r.request(editPath, 'POST', { ...input, description: 'Different' })).status, 409, 'edit receipt must refuse changed facts')
    const current = await r.read<MaintenanceHistory>(path)
    assert.equal(current.bills[0].edits.length, 1)
    const next = { ...input, requestId: randomUUID(), expectedRevision: 1, description: 'Second', invoiceTotal: '1000', reason: 'Second reason' }
    const conflicting = await Promise.all([r.request(editPath, 'POST', next), r.request(editPath, 'POST', { ...next, requestId: randomUUID(), description: 'Other' })])
    assert.deepEqual(conflicting.map(x => x.status).sort(), [201, 409], 'stale concurrent edits must not overwrite an accepted version')
    const final = await r.read<MaintenanceHistory>(path), saved = final.bills[0]
    assert.deepEqual(saved.original, b.original, 'original complete invoice facts actor and time must remain unchanged')
    assert.deepEqual(saved.edits[0], { maintenanceDate: '2024-12-31', description: 'Corrected', invoiceTotal: '750.00', currency: 'SEK', revision: 1, reason: 'Checked invoice', entryActor: r.account.email, entryTime: saved.edits[0].entryTime }, 'prior complete invoice facts must survive subsequent edits')
    assert.equal(saved.edits[1].entryActor, r.account.email)
    assert.ok(Date.parse(saved.edits[1].entryTime) >= Date.parse(saved.original.entryTime))
    assert.equal(saved.revision, 2)
    assert.equal(final.bills.length, 1, 'audit versions must never become additional bills')
    assert.equal(final.lifetimeTotal, '1000.00', 'only current invoice facts count in monetary totals')
    assert.deepEqual(final.years, [{ year: '2024', total: '1000.00' }])
    const other = await r.create<Vehicle>('/v1/vehicles', { ...van, registrationNumber: 'OTHER' })
    assert.equal((await r.read<MaintenanceHistory>(`/v1/vehicles/${other.id}/maintenance`)).bills.length, 0, 'other vehicle must not expose this bill')
    assert.equal((await r.request(`/v1/vehicles/${other.id}/maintenance/${b.id}/edits`, 'POST', next)).status, 404, 'bill edits cannot change vehicle ownership')
    assert.equal((await r.read<MaintenanceHistory>(`/v1/vehicles/${other.id}/maintenance`)).lifetimeTotal, '0.00')
    assert.deepEqual(await r.read(path), final, 'wrong vehicle edit cannot alter original history')
  } finally { await r.cleanup() }
})

test('maintenance bills stay on their vehicle across repeated project stays without duplicate monetary counting', { timeout: 90000 }, async () => {
  const r = await maintenanceFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles', van), path = `/v1/vehicles/${v.id}/maintenance`
    const p = await r.create<{id:number}>('/v1/projects', { name: 'Repeated', location: null, updatedBy: null, lastUpdatedDate: null })
    for (const [revision, from, to, date] of [[0, null, p.id, '2025-01-01'], [1, p.id, null, '2025-01-02'], [2, null, p.id, '2025-02-01'], [3, p.id, null, '2025-02-02']] as const) {
      const moved = await r.request(`/v1/vehicles/${v.id}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: revision, fromProjectId: from, toProjectId: to, eventDate: date, eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Staff' }, reason: '' }); assert.equal(moved.status, 200)
      if (revision === 0) await r.create(path, billInput({ maintenanceDate: '2025-01-01' }))
      if (revision === 2) await r.create(path, billInput({ maintenanceDate: '2025-02-01', invoiceTotal: '750' }))
    }
    const h = await r.read<MaintenanceHistory>(path)
    assert.equal(h.bills.length, 2, 'repeated project stays must not manufacture another bill')
    assert.ok(h.bills.every(b => b.vehicleId === v.id), 'maintenance ownership must remain on vehicle after moves')
    assert.equal(h.lifetimeTotal, '2000.00', 'project stays and audit context cannot duplicate monetary counting')
    assert.deepEqual(h.years, [{ year: '2025', total: '2000.00' }])
  } finally { await r.cleanup() }
})

test('maintenance HTTP independently denies missing forged and rejected sessions on every operation', { timeout: 90000 }, async () => {
  const r = await maintenanceFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles', van), path = `/v1/vehicles/${v.id}/maintenance`
    const h = await r.create<MaintenanceHistory>(path, billInput())
    const [header, payload] = r.session.token.split('.')
    for (const auth of ['', 'Bearer invalid', `Bearer ${header}.${payload}.forged`]) for (const [url, method, input] of [
      [path, 'GET', undefined], [path, 'POST', billInput()], [`${path}/${h.bills[0].id}/edits`, 'POST', { ...billInput(), expectedRevision: 0, reason: 'Forged' }]
    ] as const) assert.equal((await r.request(url, method, input, auth)).status, 401, 'every maintenance operation must require independently verified HTTP identity')
    assert.deepEqual(await r.read(path), h, 'denied operations leave history totals and audits unchanged')
    assert.equal((await r.request('/v1/vehicles/2147483647/maintenance')).status, 404)
    assert.equal((await r.request('/v1/vehicles/2147483647/maintenance', 'POST', billInput())).status, 404)
  } finally { await r.cleanup() }
})

test('migration9 protects new bills audits sequences and upgrades immutable released inventories', { timeout: 90000 }, async () => {
  const { createTestDatabase } = await import('../support/database')
  const { migrations } = await import('../../src/main/db/migrations')
  const { upgradePostgresDatabase } = await import('../../src/main/db/migrations/runPostgres')
  const db = await createTestDatabase()
  try {
    await db.db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT NOW())')
    for (const m of migrations.filter(m => m.version >= 2 && m.version <= 8)) {
      await m.up(db.db); await db.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [m.version,m.name])
    }
    await db.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${db.schema} GRANT ALL ON TABLES TO anon, authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA ${db.schema} GRANT ALL ON SEQUENCES TO anon, authenticated;`)
    const vehicle = await db.db.query("INSERT INTO vehicles(registration_number,vehicle_type,owner) VALUES ('LEGACY17','Van','Owner') RETURNING id")
    const id = Number(vehicle.rows[0].id)
    await db.db.exec('ALTER TABLE schema_migrations ADD CONSTRAINT reject9 CHECK (version <= 8)')
    await assert.rejects(() => upgradePostgresDatabase(db.db), /reject9/, 'migration9 failure must roll back its entire schema')
    assert.equal((await db.db.queryOne("SELECT to_regclass('maintenance_bills') AS table"))?.table, null)
    await db.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT reject9')
    await upgradePostgresDatabase(db.db); await upgradePostgresDatabase(db.db)
    assert.deepEqual((await db.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r => r.version), [2,3,4,5,6,7,8,9,10,11,12,13,14])
    assert.equal((await db.db.queryOne('SELECT owner FROM vehicles WHERE id = ?', [id]))?.owner, 'Owner', 'migration9 must preserve legacy vehicle facts')
    await db.db.query(`INSERT INTO maintenance_bills(vehicle_id,request_id,request_payload,maintenance_date,description,currency,invoice_total,entry_actor) VALUES (?, 'immutable17', '{}', '2025-01-01','Original','SEK',1,'trusted')`, [id])
    await db.db.exec("INSERT INTO maintenance_bill_edits(bill_id,revision,request_id,request_payload,maintenance_date,description,currency,invoice_total,reason,entry_actor) SELECT id,1,'edit17','{}','2025-01-01','Edit','SEK',2,'Reason','trusted' FROM maintenance_bills")
    for (const table of ['maintenance_bills', 'maintenance_bill_edits']) {
      assert.equal((await db.db.queryOne('SELECT relrowsecurity AS rls FROM pg_class WHERE oid = ?::regclass', [table]))?.rls, true, 'new maintenance tables require deliberate RLS')
      for (const role of ['anon','authenticated']) {
        assert.equal((await db.db.queryOne("SELECT has_table_privilege(?, ?, 'SELECT,INSERT,UPDATE,DELETE') AS allowed", [role, `${db.schema}.${table}`]))?.allowed, false, 'direct client ACL must deny maintenance tables')
        assert.equal((await db.db.queryOne("SELECT has_sequence_privilege(?, ?, 'USAGE,SELECT,UPDATE') AS allowed", [role, `${db.schema}.${table}_id_seq`]))?.allowed, false, 'direct client ACL must deny maintenance sequences')
      }
      // Even accidental future grants/permissive policies cannot undo the restrictive denial.
      await db.db.exec(`GRANT USAGE ON SCHEMA ${db.schema} TO anon; GRANT SELECT ON ${table} TO anon; CREATE POLICY accidental_read ON ${table} FOR SELECT TO anon USING (true);`)
      await db.db.transaction(async tx => { await tx.exec('SET LOCAL ROLE anon'); assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows, [], 'restrictive maintenance policy must deny accidental permissive reads') })
    }
    await assert.rejects(() => db.db.exec("UPDATE maintenance_bills SET description = 'Rewrite'"), /immutable/, 'original invoice must reject silent rewrite')

    await assert.rejects(() => db.db.exec('DELETE FROM maintenance_bill_edits'), /immutable/, 'prior edit history must reject erasure')
  } finally { await db.cleanup() }
})
