import type { DatabaseAdapter } from '../adapter'

/** Migration13 appends private local records after the checked1–12 composition. */
export async function addReminderRecords(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE reminder_authority_guard (id INTEGER PRIMARY KEY CHECK (id = 1));
    INSERT INTO reminder_authority_guard VALUES (1);
    CREATE TABLE reminder_protected_owners (issuer TEXT NOT NULL, subject TEXT NOT NULL, PRIMARY KEY (issuer,subject));
    CREATE TABLE reminder_maintainers (
      issuer TEXT NOT NULL, subject TEXT NOT NULL, active BOOLEAN NOT NULL,
      entry_actor TEXT NOT NULL, entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (issuer, subject)
    );
    CREATE TABLE reminder_authority_events (
      revision INTEGER PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, request_payload JSONB NOT NULL,
      issuer TEXT NOT NULL, subject TEXT NOT NULL, active BOOLEAN NOT NULL,
      entry_actor TEXT NOT NULL, actor_subject TEXT NOT NULL, entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE reminder_account_lifecycle (
      issuer TEXT NOT NULL, subject TEXT NOT NULL, reservation TEXT, unavailable BOOLEAN NOT NULL DEFAULT false,
      PRIMARY KEY (issuer, subject)
    );
    CREATE TABLE vehicle_deadline_records (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK (kind IN ('insurance','inspection')),
      revision INTEGER NOT NULL CHECK (revision > 0),
      request_id TEXT NOT NULL, request_payload JSONB NOT NULL,
      facts JSONB NOT NULL, completion_date DATE,
      action TEXT NOT NULL CHECK (action IN ('record','complete','correct')),
      reason TEXT NOT NULL, entry_actor TEXT NOT NULL,
      actor_issuer TEXT NOT NULL, actor_subject TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (vehicle_id, kind, revision), UNIQUE (vehicle_id, request_id)
    );
    CREATE FUNCTION reject_deadline_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Deadline history is immutable'; END $$;
    REVOKE ALL ON FUNCTION reject_deadline_history_change() FROM PUBLIC, anon, authenticated;
    CREATE TRIGGER immutable_reminder_authority BEFORE UPDATE OR DELETE ON reminder_authority_events
      FOR EACH ROW EXECUTE FUNCTION reject_deadline_history_change();
    CREATE TRIGGER immutable_deadline_record BEFORE UPDATE OR DELETE ON vehicle_deadline_records
      FOR EACH ROW EXECUTE FUNCTION reject_deadline_history_change();
  `)
  for (const table of ['reminder_authority_guard', 'reminder_protected_owners', 'reminder_maintainers', 'reminder_authority_events', 'reminder_account_lifecycle', 'vehicle_deadline_records']) {
    await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
      CREATE POLICY reminder_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);`)
  }
  await db.exec('REVOKE ALL ON SEQUENCE vehicle_deadline_records_id_seq FROM PUBLIC, anon, authenticated;')
}
