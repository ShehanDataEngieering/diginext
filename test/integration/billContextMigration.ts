import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { migrations } from '../../src/main/db/migrations'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'

test('bill context migration preserves original invoice bytes rolls back failed upgrade and protects private immutable audits', { timeout: 90000 }, async () => {
  const f = await createTestDatabase()
  try {
    await f.db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT NOW())')
    for (const m of migrations.filter(m => m.version >= 2 && m.version < 11)) {
      await m.up(f.db); await f.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [m.version, m.name])
    }
    await f.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${f.schema} GRANT ALL ON TABLES TO anon, authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA ${f.schema} GRANT ALL ON SEQUENCES TO anon, authenticated;`)
    const v = await f.db.queryOne("INSERT INTO vehicles(registration_number,vehicle_type,owner) VALUES ('UPGRADE19','Van','Owner') RETURNING id")
    const b = await f.db.queryOne(`INSERT INTO maintenance_bills(vehicle_id,request_id,request_payload,maintenance_date,description,currency,invoice_total,entry_actor)
      VALUES (?, 'original19', '{"original":"preserve exactly"}', '2025-01-01', 'Original invoice', 'SEK', 1250.01, 'trusted') RETURNING id`, [v!.id])
    const bytes = await f.db.queryOne('SELECT row_to_json(b)::text AS bytes FROM maintenance_bills b WHERE id = ?', [b!.id])
    await f.db.exec('ALTER TABLE schema_migrations ADD CONSTRAINT reject11 CHECK (version < 11)')
    await assert.rejects(() => upgradePostgresDatabase(f.db), /reject11/, 'failed migration11 must roll back its entire schema')
    assert.equal((await f.db.queryOne("SELECT to_regclass('maintenance_bill_context_events') AS value"))?.value, null)
    assert.deepEqual(await f.db.queryOne('SELECT row_to_json(b)::text AS bytes FROM maintenance_bills b WHERE id = ?', [b!.id]), bytes)
    await f.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT reject11')
    await upgradePostgresDatabase(f.db); await upgradePostgresDatabase(f.db)
    assert.deepEqual((await f.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r => Number(r.version)), migrations.filter(m => m.version >= 2).map(m => m.version), 'upgrade ledger must contain exactly the ordered installed migrations')
    assert.deepEqual(await f.db.queryOne('SELECT row_to_json(b)::text AS bytes FROM maintenance_bills b WHERE id = ?', [b!.id]), bytes, 'migration must preserve original invoice storage bytes')
    const table = 'maintenance_bill_context_events'
    assert.equal((await f.db.queryOne('SELECT relrowsecurity AS rls FROM pg_class WHERE oid = ?::regclass', [table]))?.rls, true, 'context audit table requires deliberate RLS')
    for (const role of ['anon', 'authenticated']) {
      assert.equal((await f.db.queryOne("SELECT has_table_privilege(?, ?, 'SELECT,INSERT,UPDATE,DELETE') AS allowed", [role, `${f.schema}.${table}`]))?.allowed, false, 'direct client ACL must deny context audit table')
      assert.equal((await f.db.queryOne("SELECT has_sequence_privilege(?, ?, 'USAGE,SELECT,UPDATE') AS allowed", [role, `${f.schema}.${table}_id_seq`]))?.allowed, false, 'direct client ACL must deny context audit sequence')
    }
    await f.db.query(`INSERT INTO maintenance_bill_context_events(bill_id,revision,status,stay_snapshot,bill_revision,movement_revision,reason,entry_actor)
      VALUES (?,1,'SELECTED','{"original":"snapshot"}',0,0,'Original reason','trusted')`, [b!.id])
    await assert.rejects(() => f.db.exec(`UPDATE ${table} SET reason = 'Rewritten'`), /immutable/, 'context audit cannot silently rewrite prior selection')
    await assert.rejects(() => f.db.exec(`DELETE FROM ${table}`), /immutable/, 'context audit cannot erase prior selection')
    await f.db.exec(`GRANT USAGE ON SCHEMA ${f.schema} TO anon; GRANT SELECT ON ${table} TO anon; CREATE POLICY accidental_read ON ${table} FOR SELECT TO anon USING (true)`)
    await f.db.transaction(async tx => { await tx.exec('SET LOCAL ROLE anon'); assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows, [], 'restrictive context RLS must deny an accidental permissive grant') })
  } finally { await f.cleanup() }
})
