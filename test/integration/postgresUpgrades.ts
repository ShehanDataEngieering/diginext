import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initDb, closeDb, getDb } from '../../src/main/db/connection'
import { applySchema } from '../../src/main/db/schema'
import { createItem } from '../../src/main/db/repositories/items'
import { createItemUnit, getItemUnitById } from '../../src/main/db/repositories/itemUnits'
import { createTestDatabase } from '../support/database'

// This is the released PostgreSQL startup baseline, not the SQLite migration body.
async function legacyInventory() {
  const fixture = await createTestDatabase()
  await applySchema(fixture.db)
  await fixture.db.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [1, 'initial schema'])
  const item = await createItem(fixture.db, { category: 'Test', name: 'Legacy harness', initialStock: 0 })
  // Seed the released format directly: current writers require newer schema.
  const inserted = await fixture.db.query(`INSERT INTO item_units
    (item_id, serial_id, audit_date, remarks, status, photo_evidence_ref) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
    [item.id, 'LEGACY-001', '2026-10-01', 'Preserve this history', 'Available', 'legacy-evidence.png'])
  const unit = { id: Number(inserted.rows[0].id) }
  await fixture.db.query('INSERT INTO item_unit_photos (item_unit_id, photo_ref, sort_order) VALUES (?, ?, ?)', [unit.id, 'legacy-evidence.png', 0])
  return { ...fixture, unit }
}

test('an existing inventory upgrades once and restarting does not repeat the legacy gallery backfill', async () => {
  const fixture = await legacyInventory()
  process.env.POSTGRES_CONNECTION_STRING = fixture.connectionString
  process.env.DIGINEXT_ENV = 'test'
  process.env.DIGINEXT_TEST_SCHEMA = fixture.schema
  try {
    await assert.doesNotReject(() => initDb(), 'legacy reconciliation must not replay SQLite migration SQL')
    const first = getDb()
    assert.equal((await getItemUnitById(first, fixture.unit.id))?.remarks, 'Preserve this history')
    await closeDb()
    // A legacy cover can outlive gallery metadata; a restart must not re-run a released backfill.
    await fixture.db.query('DELETE FROM item_unit_photos WHERE item_unit_id = ?', [fixture.unit.id])
    await assert.doesNotReject(() => initDb(), 'restarting an upgraded inventory must succeed')
    const restarted = getDb()
    const unit = await getItemUnitById(restarted, fixture.unit.id)
    assert.equal(unit?.serialId, 'LEGACY-001')
    assert.deepEqual(unit?.photoRefs, [], 'an applied migration must not silently regenerate gallery rows')
  } finally { await closeDb(); await fixture.cleanup() }
})

test('a rejected version record rolls back both schema changes and gallery backfill, then permits retry', async () => {
  const fixture = await legacyInventory()
  try {
    await fixture.db.query('DELETE FROM item_unit_photos WHERE item_unit_id = ?', [fixture.unit.id])
    await fixture.db.exec('DROP INDEX idx_item_units_serial_id')
    // A real PostgreSQL failure after the migration work, without stubbing the upgrade.
    await fixture.db.exec('ALTER TABLE schema_migrations ADD CONSTRAINT test_reject_upgrade CHECK (version <= 1)')
    const { upgradePostgresDatabase } = await import('../../src/main/db/migrations/runPostgres')
    await assert.rejects(() => upgradePostgresDatabase(fixture.db), /test_reject_upgrade/)
    assert.deepEqual((await getItemUnitById(fixture.db, fixture.unit.id))?.photoRefs, [], 'failed migration data must roll back')
    assert.equal((await fixture.db.queryOne('SELECT to_regclass(?) AS name', [`${fixture.schema}.idx_item_units_serial_id`]))?.name, null, 'failed migration DDL must roll back')
    assert.deepEqual((await fixture.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((row) => row.version), [1])
    await fixture.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT test_reject_upgrade')
    await upgradePostgresDatabase(fixture.db)
    const restored = await getItemUnitById(fixture.db, fixture.unit.id)
    assert.equal(restored?.remarks, 'Preserve this history')
    assert.deepEqual(restored?.photoRefs, ['legacy-evidence.png'])
  } finally { await fixture.cleanup() }
})

test('two startup operations reconcile the same inventory exactly once', async () => {
  const fixture = await legacyInventory()
  try {
    // Widen the actual database overlap; this is a provider-boundary fixture, not a mocked migration.
    await fixture.db.exec(`CREATE FUNCTION delay_version_record() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.version = 2 THEN PERFORM pg_sleep(1); END IF; RETURN NEW; END $$`)
    await fixture.db.exec('CREATE TRIGGER delay_version BEFORE INSERT ON schema_migrations FOR EACH ROW EXECUTE FUNCTION delay_version_record()')
    const { upgradePostgresDatabase } = await import('../../src/main/db/migrations/runPostgres')
    const outcomes = await Promise.allSettled([upgradePostgresDatabase(fixture.db), upgradePostgresDatabase(fixture.db)])
    assert.deepEqual(outcomes.map((result) => result.status), ['fulfilled', 'fulfilled'], 'concurrent startups must both finish successfully')
    assert.deepEqual((await fixture.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((row) => row.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    assert.deepEqual((await getItemUnitById(fixture.db, fixture.unit.id))?.photoRefs, ['legacy-evidence.png'])
  } finally { await fixture.cleanup() }
})

test('a clean inventory initializes without inventing a legacy version and survives restart', async () => {
  const fixture = await createTestDatabase()
  process.env.POSTGRES_CONNECTION_STRING = fixture.connectionString
  process.env.DIGINEXT_ENV = 'test'
  process.env.DIGINEXT_TEST_SCHEMA = fixture.schema
  try {
    await assert.doesNotReject(() => initDb(), 'clean initialization must use PostgreSQL migrations')
    const db = getDb()
    const item = await createItem(db, { category: 'Test', name: 'New inventory', initialStock: 0 })
    const unit = await createItemUnit(db, { itemId: item.id, serialId: 'CLEAN-001', assignedProjectId: null,
      auditDate: null, remarks: 'New data', status: 'Available', photoEvidenceRef: null })
    assert.deepEqual((await db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((row) => row.version), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    await closeDb()
    const restarted = await initDb()
    assert.equal((await getItemUnitById(restarted, unit.id))?.remarks, 'New data')
  } finally { await closeDb(); await fixture.cleanup() }
})
