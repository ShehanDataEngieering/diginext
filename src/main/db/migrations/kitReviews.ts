import type { DatabaseAdapter } from '../adapter'

/** Ordered14 follows actual checked13; released migration bodies remain unchanged. */
export async function addKitReviews(db: DatabaseAdapter): Promise<void> {
  await db.exec(`CREATE TABLE kit_release_events (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE, request_payload JSONB NOT NULL,
    unit_id INTEGER NOT NULL REFERENCES item_units(id) ON DELETE RESTRICT,
    hold_id INTEGER NOT NULL UNIQUE REFERENCES kit_holds(id) ON DELETE RESTRICT,
    payload JSONB NOT NULL
  );
  CREATE INDEX kit_release_unit ON kit_release_events(unit_id, id);`)
  await db.exec(`CREATE TABLE kit_release_photos (
    release_id INTEGER NOT NULL REFERENCES kit_release_events(id) ON DELETE RESTRICT,
    reference TEXT NOT NULL, PRIMARY KEY(release_id, reference)
  );
  CREATE INDEX kit_release_reference ON kit_release_photos(reference);`)
  await db.exec(`CREATE TABLE kit_corrections (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id TEXT NOT NULL UNIQUE, request_payload JSONB NOT NULL,
    unit_id INTEGER NOT NULL, check_request_id TEXT NOT NULL, payload JSONB NOT NULL,
    FOREIGN KEY (unit_id, check_request_id) REFERENCES kit_checks(unit_id, request_id) ON DELETE RESTRICT
  );
  CREATE INDEX kit_correction_check ON kit_corrections(unit_id, check_request_id, id);
  CREATE TABLE kit_correction_photos (
    correction_id INTEGER NOT NULL REFERENCES kit_corrections(id) ON DELETE RESTRICT,
    reference TEXT NOT NULL, PRIMARY KEY(correction_id, reference)
  );
  CREATE INDEX kit_correction_reference ON kit_correction_photos(reference);`)
  for (const table of ['kit_corrections', 'kit_correction_photos', 'kit_release_photos']) await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
    CREATE POLICY diginext_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
    CREATE TRIGGER immutable_${table} BEFORE UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION reject_kit_evidence_change();`)
  await db.exec('REVOKE ALL ON SEQUENCE kit_corrections_id_seq FROM PUBLIC, anon, authenticated')
  await db.exec(`ALTER TABLE kit_release_events ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON kit_release_events FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SEQUENCE kit_release_events_id_seq FROM PUBLIC, anon, authenticated;
    CREATE POLICY diginext_service_only ON kit_release_events AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
    CREATE TRIGGER immutable_kit_release_events BEFORE UPDATE OR DELETE ON kit_release_events FOR EACH ROW EXECUTE FUNCTION reject_kit_evidence_change();`)
}
