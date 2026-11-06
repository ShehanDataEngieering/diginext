import type { DatabaseAdapter } from '../adapter'

export async function addHandoverEvidence(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE handover_snapshots (
      handover_id INTEGER PRIMARY KEY REFERENCES handovers(id) ON DELETE RESTRICT,
      payload JSONB NOT NULL
    );
    CREATE TABLE handover_snapshot_photos (
      handover_id INTEGER NOT NULL REFERENCES handover_snapshots(handover_id) ON DELETE RESTRICT,
      reference TEXT NOT NULL,
      PRIMARY KEY (handover_id, reference)
    );
    CREATE INDEX handover_snapshot_photo_reference ON handover_snapshot_photos(reference);
    CREATE FUNCTION reject_handover_evidence_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Completed handover evidence is immutable';
    END $$;
    REVOKE ALL ON FUNCTION reject_handover_evidence_change() FROM PUBLIC, anon, authenticated;
    CREATE TRIGGER immutable_handover_snapshot BEFORE UPDATE OR DELETE ON handover_snapshots
      FOR EACH ROW EXECUTE FUNCTION reject_handover_evidence_change();
    CREATE TRIGGER immutable_handover_snapshot_photos BEFORE UPDATE OR DELETE ON handover_snapshot_photos
      FOR EACH ROW EXECUTE FUNCTION reject_handover_evidence_change();
  `)
  // Natural keys: neither table creates or requires a sequence.
  for (const table of ['handover_snapshots', 'handover_snapshot_photos']) {
    await db.exec(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;
      CREATE POLICY diginext_service_only ON ${table} AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);`)
  }
}
