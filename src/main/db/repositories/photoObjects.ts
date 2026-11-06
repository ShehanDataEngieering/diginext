import type { DatabaseAdapter } from '../adapter'

export class PhotoReferenceUnavailableError extends Error {
  constructor() { super('This photo is being removed. Upload it again before saving.') }
}

// Transaction locks work with Supavisor's transaction pooling. Writers hold
// these until their reference rows commit; cleanup uses the same lock before
// durably retiring a reference. Never keep a DB transaction open for Storage.
async function lockPhoto(db: DatabaseAdapter, reference: string): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':diginext:photo'), hashtext(?))", [reference])
}

/** Call inside the transaction that creates/replaces these reference rows. */
export async function protectPhotoReferences(db: DatabaseAdapter, references: (string | null)[]): Promise<void> {
  for (const reference of [...new Set(references.filter((value): value is string => !!value))].sort()) {
    await lockPhoto(db, reference)
    if (await db.queryOne('SELECT reference FROM photo_object_deletions WHERE reference = ?', [reference])) {
      throw new PhotoReferenceUnavailableError()
    }
  }
}

/** Mutable galleries and immutable completed evidence share original-byte ownership. */
async function isPhotoReferenced(db: DatabaseAdapter, reference: string): Promise<boolean> {
  return !!await db.queryOne(`
    SELECT 1 AS used FROM item_unit_photos WHERE photo_ref = ?
    UNION ALL SELECT 1 FROM item_units WHERE photo_evidence_ref = ?
    UNION ALL SELECT 1 FROM photo_log WHERE photo_evidence_ref = ?
    UNION ALL SELECT 1 FROM handovers WHERE signature_ref = ?
    UNION ALL SELECT 1 FROM handover_snapshot_photos WHERE reference = ?
    LIMIT 1
  `, [reference, reference, reference, reference, reference])
}

/** Commit before Storage removal, including retries after ambiguous failures. */
export async function reservePhotoDeletion(db: DatabaseAdapter, reference: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockPhoto(tx, reference)
    if (await isPhotoReferenced(tx, reference)) return false
    await tx.query('INSERT INTO photo_object_deletions (reference) VALUES (?) ON CONFLICT DO NOTHING', [reference])
    return true
  })
}
