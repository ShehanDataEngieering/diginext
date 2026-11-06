import assert from 'node:assert/strict'
import { test } from 'node:test'
import { migrations } from '../../src/main/db/migrations'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import type { UnitHistory, ValuableUnit } from '../../src/shared/ipc'

test('ordered migration12 rolls back its real late DDL failure then retries without inventing valuable legacy history', { timeout: 120000 }, async () => {
  assert.deepEqual(migrations.map(m => m.version), [1,2,3,4,5,6,7,8,9,10,11,12,13,14], 'final qualification requires the actual checked ordered source, with no placeholder versions')
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await database.db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT NOW())')
    for (const migration of migrations.filter(m => m.version >= 2 && m.version <= 6)) {
      await migration.up(database.db)
      await database.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [migration.version, migration.name])
    }
    // Real owned legacy rows predate the dated-history upgrade. The upgrade,
    // rather than a test response, must retain their unknown starting facts.
    const project = (await database.db.query("INSERT INTO projects(name,status) VALUES ('Ordered legacy project','active') RETURNING id")).lastInsertRowid
    const item = (await database.db.query("INSERT INTO items(category,name,initial_stock) VALUES ('Existing category','Ordered legacy kit',1) RETURNING id")).lastInsertRowid
    const unit = (await database.db.query("INSERT INTO item_units(item_id,assigned_project_id,status,audit_date) VALUES (?,?,'In Use','1980-01-01') RETURNING id", [item, project])).lastInsertRowid
    for (const migration of migrations.filter(m => m.version >= 7 && m.version <= 11)) {
      await migration.up(database.db)
      await database.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [migration.version, migration.name])
    }
    account = await createTestAccount()
    const session = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db, { now: () => Date.parse('2026-11-06T12:00:00Z') })
    const request = (path: string, method = 'GET', body?: unknown) => fetch(service!.url + path, { method,
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const history = async (): Promise<UnitHistory> => { const response = await request(`/v1/item-units/${unit}/history`); assert.equal(response.status, 200); return response.json() }
    const before = await history()
    assert.equal(before.stays[0].days, null)
    const ledger = (await database.db.query('SELECT * FROM schema_migrations ORDER BY version')).rows
    assert.deepEqual(ledger.map(r => r.version), [2,3,4,5,6,7,8,9,10,11])
    await database.db.exec('CREATE TABLE kit_holds (owned_collision BOOLEAN)')
    await assert.rejects(() => upgradePostgresDatabase(database.db), error => !!error && typeof error === 'object' && 'code' in error && error.code === '42P07' && String(error).includes('kit_holds'), 'actual late migration12 collision must activate before rollback assertions')
    assert.equal((await database.db.queryOne("SELECT to_regclass('kit_checks') AS name"))?.name, null, 'failed migration12 must roll back earlier evidence tables')
    assert.equal((await database.db.queryOne("SELECT to_regclass('kit_authority_principals') AS name"))?.name, null, 'failed migration12 must roll back earlier protected-principal DDL')
    assert.equal((await database.db.queryOne("SELECT count(*)::int AS count FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='item_units' AND column_name='is_valuable'"))?.count, 0, 'failed migration12 must roll back its unit flag')
    assert.deepEqual((await database.db.query('SELECT * FROM schema_migrations ORDER BY version')).rows, ledger)
    assert.deepEqual(await history(), before, 'failed migration12 preserves actual public legacy history')
    await database.db.exec('DROP TABLE kit_holds')
    await upgradePostgresDatabase(database.db)
    await upgradePostgresDatabase(database.db)
    assert.deepEqual((await database.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r => r.version), [2,3,4,5,6,7,8,9,10,11,12,13,14], 'retry and restart apply exactly the ordered PostgreSQL versions without inventing legacy1')
    assert.deepEqual(await history(), before, 'successful ordered upgrade preserves original public facts')
    const listed = await request('/v1/valuable-units')
    assert.equal(listed.status, 200)
    const initial = (await listed.json() as ValuableUnit[]).find(v => v.history.unit.id === unit)!
    assert.equal(initial.valuable, false)
    assert.deepEqual(initial.checks, [])
    const marked = await request(`/v1/valuable-units/${unit}`, 'PUT', { valuable: true, expectedRevision: before.revision })
    assert.equal(marked.status, 200)
    const current: ValuableUnit = await marked.json()
    assert.deepEqual(current.checks, [], 'marking legacy assigned inventory valuable cannot fabricate completed historical checks')
    assert.equal(current.history.stays[0].days, null)
    assert.equal(current.history.totals[0].incomplete, true)
  } finally { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
})
