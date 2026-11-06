import type { DatabaseAdapter } from '../adapter'

export async function addMaintenance(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE maintenance_bills (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      request_id TEXT NOT NULL,
      request_payload JSONB NOT NULL,
      maintenance_date DATE NOT NULL,
      description TEXT NOT NULL CHECK (length(btrim(description)) > 0),
      currency TEXT NOT NULL CHECK (currency = 'SEK'),
      invoice_total NUMERIC(18,2) NOT NULL CHECK (invoice_total > 0),
      entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (vehicle_id, request_id)
    );
    CREATE TABLE maintenance_bill_edits (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      bill_id INTEGER NOT NULL REFERENCES maintenance_bills(id) ON DELETE RESTRICT,
      revision INTEGER NOT NULL CHECK (revision > 0),
      request_id TEXT NOT NULL,
      request_payload JSONB NOT NULL,
      maintenance_date DATE NOT NULL,
      description TEXT NOT NULL CHECK (length(btrim(description)) > 0),
      currency TEXT NOT NULL CHECK (currency = 'SEK'),
      invoice_total NUMERIC(18,2) NOT NULL CHECK (invoice_total > 0),
      reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
      entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (bill_id, request_id), UNIQUE (bill_id, revision)
    );
    CREATE INDEX maintenance_bills_vehicle ON maintenance_bills(vehicle_id, id);
    CREATE FUNCTION reject_maintenance_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Maintenance history is immutable'; END $$;
    REVOKE ALL ON FUNCTION reject_maintenance_history_change() FROM PUBLIC, anon, authenticated;
    CREATE TRIGGER immutable_maintenance_bill BEFORE UPDATE OR DELETE ON maintenance_bills
      FOR EACH ROW EXECUTE FUNCTION reject_maintenance_history_change();
    CREATE TRIGGER immutable_maintenance_edit BEFORE UPDATE OR DELETE ON maintenance_bill_edits
      FOR EACH ROW EXECUTE FUNCTION reject_maintenance_history_change();
    ALTER TABLE maintenance_bill_edits ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON maintenance_bill_edits FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SEQUENCE maintenance_bill_edits_id_seq FROM PUBLIC, anon, authenticated;
    CREATE POLICY maintenance_service_only ON maintenance_bill_edits AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
    ALTER TABLE maintenance_bills ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON maintenance_bills FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SEQUENCE maintenance_bills_id_seq FROM PUBLIC, anon, authenticated;
    CREATE POLICY maintenance_service_only ON maintenance_bills AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  `)
}
