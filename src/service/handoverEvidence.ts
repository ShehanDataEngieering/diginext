import type { DatabaseAdapter } from '../main/db/adapter'
import { getItemUnitById } from '../main/db/repositories/itemUnits'
import { getHandoverById } from '../main/db/repositories/handovers'
import { listPhotoLog } from '../main/db/repositories/photoLog'
import { protectPhotoReferences } from '../main/db/repositories/photoObjects'
import type { HandoverEvidence, HandoverInput } from '../shared/ipc'
import type { PhotoStore } from './photoStore'
import { RequestError } from './request'

/** Verify immutable byte candidates before acquiring completion/assignment locks. */
export async function validateHandoverPhotos(db: DatabaseAdapter, input: HandoverInput, photos?: PhotoStore): Promise<Set<string>> {
  const candidates = [input.signatureRef]
  for (const item of input.items) {
    const unit = await getItemUnitById(db, item.itemUnitId)
    if (unit) candidates.push(unit.photoEvidenceRef, ...unit.photoRefs)
  }
  candidates.push(...(await listPhotoLog(db)).filter((entry) => entry.projectId === input.projectId).map((entry) => entry.photoEvidenceRef))
  const references = [...new Set(candidates.filter((reference): reference is string => !!reference))]
  // Preserve the known cleanup conflict before provider I/O. These short locks
  // are released before reads; completion rechecks under its actual pin locks.
  if (references.length) await db.transaction((tx) => protectPhotoReferences(tx, references))
  let next = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([Promise.all(Array.from({ length: Math.min(4, references.length) }, async () => {
      while (next < references.length) {
        const reference = references[next++]
        if (!photos || !await photos.read(reference)) throw new RequestError('Original handover photo is unavailable. Restore the photo or refresh the handover before completing.', 409)
      }
    })), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Original photo validation timed out.')), 10_000)
      timer.unref()
    })])
  } finally { if (timer) clearTimeout(timer) }
  return new Set(references)
}

/** Caller holds all selected unit rows. Capture before applying closeout edits. */
export async function prepareHandoverEvidence(tx: DatabaseAdapter, input: HandoverInput, verifiedReferences: Set<string>) {
  // Log deletion/retagging must finish before selection or wait until capture commits.
  await tx.query('SELECT id FROM photo_log WHERE project_id = ? ORDER BY id FOR UPDATE', [input.projectId])
  const photoLog = (await listPhotoLog(tx)).filter((entry) => entry.projectId === input.projectId)
  const units: HandoverEvidence['units'] = []
  for (const item of input.items) {
    const original = await getItemUnitById(tx, item.itemUnitId)
    if (!original) throw new RequestError('Unit changed. Refresh the handover.', 409)
    units.push({ unitId: original.id, original, recovered: null, checklistAnswers: null,
      entered: { serialId: item.serialId !== undefined ? item.serialId : original.serialId,
        auditDate: item.auditDate !== undefined ? item.auditDate : original.auditDate,
        remarks: item.remarks !== undefined ? item.remarks : original.remarks } })
  }
  const references = [...new Set([input.signatureRef, ...photoLog.map((entry) => entry.photoEvidenceRef),
    ...units.flatMap(({ original }) => [original!.photoEvidenceRef, ...original!.photoRefs])].filter((ref): ref is string => !!ref))].sort()
  await protectPhotoReferences(tx, references)
  // Revalidate the actual locked capture against the verified immutable keys.
  // Cleanup reservations above close the validation-to-commit deletion race.
  if (references.some((reference) => !verifiedReferences.has(reference))) {
    throw new RequestError('Handover photos changed. Refresh the handover before completing.', 409)
  }
  return async (db: DatabaseAdapter, id: number): Promise<void> => {
    const handover = await getHandoverById(db, id)
    if (!handover) throw new Error('Handover disappeared during completion.')
    const clock = await db.queryOne('SELECT CURRENT_TIMESTAMP AS captured_at')
    const capturedAt = new Date(String(clock!.captured_at)).toISOString()
    const evidence: HandoverEvidence = { state: 'captured', capturedAt, units, photoLog }
    await db.query('INSERT INTO handover_snapshots (handover_id, payload) VALUES (?, ?::jsonb)', [id, JSON.stringify({ ...handover, evidence })])
    for (const reference of references) await db.query('INSERT INTO handover_snapshot_photos (handover_id, reference) VALUES (?, ?)', [id, reference])
  }
}
