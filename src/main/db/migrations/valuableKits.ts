import type { DatabaseAdapter } from '../adapter'

/** Unreleased migration 12; ordered 10/11 composition is required before delivery. */
export async function addValuableKits(db: DatabaseAdapter): Promise<void> {
  await db.exec(`ALTER TABLE item_units ADD COLUMN is_valuable BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE kit_authority_principals (
      issuer TEXT NOT NULL, subject TEXT NOT NULL, entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (issuer, subject)
    );
    CREATE TABLE kit_reviewer_events (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE, request_payload JSONB NOT NULL,
      issuer TEXT NOT NULL, subject TEXT NOT NULL, designated BOOLEAN NOT NULL,
      reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
      entry_actor TEXT NOT NULL, actor_principal JSONB NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX kit_reviewer_subject ON kit_reviewer_events (issuer, subject, id DESC);
    CREATE TABLE kit_account_actions (subject TEXT PRIMARY KEY, reservation TEXT NOT NULL, in_flight BOOLEAN NOT NULL);
    CREATE TABLE kit_checklist_versions (
      unit_id INTEGER NOT NULL REFERENCES item_units(id) ON DELETE RESTRICT,
      version INTEGER NOT NULL CHECK (version > 0), components JSONB NOT NULL,
      entry_actor TEXT NOT NULL, actor_principal JSONB NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (unit_id, version)
    );
    CREATE TABLE kit_checks (
      unit_id INTEGER NOT NULL REFERENCES item_units(id) ON DELETE RESTRICT,
      request_id TEXT NOT NULL, payload JSONB NOT NULL,
      PRIMARY KEY (unit_id, request_id)
    );
    CREATE TABLE kit_check_photos (
      unit_id INTEGER NOT NULL, request_id TEXT NOT NULL, reference TEXT NOT NULL,
      PRIMARY KEY (unit_id, request_id, reference),
      FOREIGN KEY (unit_id, request_id) REFERENCES kit_checks(unit_id, request_id) ON DELETE RESTRICT
    );
    CREATE INDEX kit_check_photo_reference ON kit_check_photos(reference);
    CREATE TABLE kit_holds (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      unit_id INTEGER NOT NULL, request_id TEXT NOT NULL, reasons JSONB NOT NULL,
      entry_actor TEXT NOT NULL, entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (unit_id, request_id) REFERENCES kit_checks(unit_id, request_id) ON DELETE RESTRICT,
      UNIQUE (unit_id, request_id)
    );
    CREATE FUNCTION reject_kit_evidence_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Completed kit evidence is immutable'; END $$;
    REVOKE ALL ON FUNCTION reject_kit_evidence_change() FROM PUBLIC, anon, authenticated;
    CREATE TRIGGER immutable_kit_reviewer_events BEFORE UPDATE OR DELETE ON kit_reviewer_events
      FOR EACH ROW EXECUTE FUNCTION reject_kit_evidence_change();
  `)
  for (const table of ['kit_authority_principals', 'kit_reviewer_events', 'kit_account_actions', 'kit_checklist_versions', 'kit_checks', 'kit_check_photos', 'kit_holds']) {
    await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
      CREATE POLICY diginext_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);`)
  }
  for (const table of ['kit_authority_principals', 'kit_checklist_versions', 'kit_checks', 'kit_check_photos', 'kit_holds']) {
    await db.exec(`CREATE TRIGGER immutable_${table} BEFORE UPDATE OR DELETE ON ${table}
      FOR EACH ROW EXECUTE FUNCTION reject_kit_evidence_change();`)
  }
  for (const sequence of ['kit_reviewer_events_id_seq', 'kit_holds_id_seq']) {
    await db.exec(`REVOKE ALL ON SEQUENCE ${sequence} FROM PUBLIC, anon, authenticated`)
  }
}
