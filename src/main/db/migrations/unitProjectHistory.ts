import type { DatabaseAdapter } from '../adapter'

export async function addUnitProjectHistory(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    ALTER TABLE item_units ADD COLUMN movement_revision INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE item_units ADD COLUMN is_removed BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE item_units ADD COLUMN history_incomplete BOOLEAN NOT NULL DEFAULT false;
    UPDATE item_units SET history_incomplete = true;
    DROP INDEX idx_item_units_serial_id;
    CREATE UNIQUE INDEX idx_item_units_serial_id ON item_units(serial_id) WHERE serial_id IS NOT NULL AND NOT is_removed;
    CREATE TABLE item_unit_movements (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      item_unit_id INTEGER NOT NULL REFERENCES item_units(id) ON DELETE RESTRICT,
      request_id TEXT NOT NULL,
      request_payload JSONB NOT NULL,
      expected_revision INTEGER NOT NULL,
      from_project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
      to_project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
      event_date TEXT,
      event_order INTEGER NOT NULL CHECK (event_order > 0),
      assigned_by JSONB,
      reason TEXT NOT NULL,
      entry_actor TEXT,
      entry_time TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (item_unit_id, request_id)
    );
    CREATE INDEX item_unit_movements_unit ON item_unit_movements(item_unit_id, id);
    CREATE INDEX item_unit_movements_from ON item_unit_movements(from_project_id);
    CREATE INDEX item_unit_movements_to ON item_unit_movements(to_project_id);
    CREATE INDEX item_unit_movements_request ON item_unit_movements(request_id);
    CREATE TABLE item_unit_movement_corrections (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      item_unit_id INTEGER NOT NULL REFERENCES item_units(id) ON DELETE RESTRICT,
      movement_id INTEGER NOT NULL REFERENCES item_unit_movements(id) ON DELETE RESTRICT,
      request_id TEXT NOT NULL,
      request_payload JSONB NOT NULL,
      replacement JSONB,
      reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
      entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (item_unit_id, request_id)
    );
    CREATE INDEX item_unit_corrections_unit ON item_unit_movement_corrections(item_unit_id, id);
    CREATE INDEX item_unit_corrections_movement ON item_unit_movement_corrections(movement_id);
    CREATE TABLE unit_operation_requests (
      request_id TEXT PRIMARY KEY,
      operation TEXT NOT NULL,
      request_payload JSONB NOT NULL,
      result JSONB NOT NULL
    );
    INSERT INTO item_unit_movements
      (item_unit_id, request_id, request_payload, expected_revision, from_project_id, to_project_id, event_date, event_order, assigned_by, reason, entry_actor, entry_time)
      SELECT id, 'legacy:' || id, '{}'::jsonb, 0, NULL, assigned_project_id, NULL, 1, NULL,
        'Legacy assignment: start date and responsible person unknown', NULL, NULL
      FROM item_units WHERE assigned_project_id IS NOT NULL;
    UPDATE item_units SET movement_revision = 1 WHERE assigned_project_id IS NOT NULL;
  `)
  for (const table of ['item_unit_movements', 'item_unit_movement_corrections', 'unit_operation_requests']) {
    await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
      CREATE POLICY diginext_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);`)
  }
  await db.exec(`REVOKE ALL ON SEQUENCE item_unit_movements_id_seq, item_unit_movement_corrections_id_seq FROM PUBLIC, anon, authenticated;`)
}
