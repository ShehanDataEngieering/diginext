import type { DatabaseAdapter } from '../adapter'

/** Migration 11 follows the checked, frozen bill-original migration 10. */
export async function addBillContext(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE maintenance_bill_context_events (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      bill_id INTEGER NOT NULL REFERENCES maintenance_bills(id) ON DELETE RESTRICT,
      revision INTEGER NOT NULL CHECK (revision > 0),
      status TEXT NOT NULL CHECK (status IN ('SELECTED', 'UNRESOLVED')),
      stay_snapshot JSONB NOT NULL,
      bill_revision INTEGER NOT NULL CHECK (bill_revision >= 0),
      movement_revision INTEGER NOT NULL CHECK (movement_revision >= 0),
      reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
      entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      request_id TEXT,
      request_payload JSONB,
      UNIQUE (bill_id, revision), UNIQUE (bill_id, request_id)
    );
    CREATE TRIGGER immutable_bill_context BEFORE UPDATE OR DELETE ON maintenance_bill_context_events
      FOR EACH ROW EXECUTE FUNCTION reject_maintenance_history_change();
    ALTER TABLE maintenance_bill_context_events ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON maintenance_bill_context_events FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SEQUENCE maintenance_bill_context_events_id_seq FROM PUBLIC, anon, authenticated;
    CREATE POLICY bill_context_service_only ON maintenance_bill_context_events AS RESTRICTIVE
      FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  `)
}
