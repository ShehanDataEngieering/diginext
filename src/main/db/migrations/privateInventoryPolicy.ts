import type { DatabaseAdapter } from '../adapter'

/** Only application-owned objects in the active schema; no tenant-wide ACL changes. */
export async function protectPrivateInventory(db: DatabaseAdapter): Promise<void> {
  const tables = ['schema_migrations', 'items', 'projects', 'item_units', 'item_unit_photos', 'transfers',
    'handovers', 'handover_items', 'photo_log', 'photo_object_deletions', 'vehicles', 'vehicle_movements', 'vehicle_movement_corrections']
  for (const table of tables) {
    const found = await db.queryOne('SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename = ?', [table])
    if (!found) continue
    await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
      CREATE POLICY diginext_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);`)
    // Serial and identity sequences belonging to this table, never another app's objects.
    const sequences = await db.query(`SELECT pg_get_serial_sequence(format('%I.%I', current_schema(), table_name), column_name) AS name
      FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ?`, [table])
    for (const { name } of sequences.rows) {
      if (typeof name === 'string') await db.exec(`REVOKE ALL ON SEQUENCE ${name} FROM PUBLIC, anon, authenticated`)
    }
  }
}
