import type { DatabaseAdapter } from '../adapter'

/** Version 10: originals belong to immutable vehicle bills, never project context. */
export async function addBillOriginals(db: DatabaseAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE bill_originals (
      bill_id INTEGER PRIMARY KEY REFERENCES maintenance_bills(id) ON DELETE RESTRICT,
      reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^bill-original-[a-f0-9-]+[.](pdf|png|jpg|jpeg|gif|webp|bmp)$'),
      extension TEXT NOT NULL CHECK (extension IN ('.pdf','.png','.jpg','.jpeg','.gif','.webp','.bmp')),
      sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
      byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 8388608),
      entry_actor TEXT NOT NULL,
      entry_time TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TRIGGER immutable_bill_original BEFORE UPDATE OR DELETE ON bill_originals
      FOR EACH ROW EXECUTE FUNCTION reject_maintenance_history_change();
    CREATE TABLE bill_original_cleanup (
      id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      bill_id INTEGER NOT NULL REFERENCES maintenance_bills(id) ON DELETE RESTRICT,
      ready_at TIMESTAMPTZ,
      reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^bill-original-[a-f0-9-]+[.](pdf|png|jpg|jpeg|gif|webp|bmp)$'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX bill_original_cleanup_bill ON bill_original_cleanup(bill_id);
    ALTER TABLE bill_originals ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON bill_originals FROM PUBLIC, anon, authenticated;
    CREATE POLICY bill_original_service_only ON bill_originals AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
    ALTER TABLE bill_original_cleanup ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON bill_original_cleanup FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SEQUENCE bill_original_cleanup_id_seq FROM PUBLIC, anon, authenticated;
    CREATE POLICY bill_original_cleanup_service_only ON bill_original_cleanup AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  `)
}
