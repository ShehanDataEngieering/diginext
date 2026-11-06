import type { KitCheck, HandoverEvidence, HandoverInput } from '../shared/ipc'
import type { DatabaseAdapter } from '../main/db/adapter'
import { getItemUnitById } from '../main/db/repositories/itemUnits'
import { getHandoverById } from '../main/db/repositories/handovers'
import { listPhotoLog } from '../main/db/repositories/photoLog'
import { PhotoReferenceUnavailableError, protectEvidenceReferences } from '../main/db/repositories/photoObjects'
import type { PhotoStore } from './photoStore'
import { RequestError } from './request'

interface HandoverPhotoValidation { verified: Set<string>; failures: Map<string, unknown> }

/** Verify original bytes outside assignment locks; locked capture decides whether
 * failed evidence must refuse completion or preserve a valuable physical return.
 */
export async function validateHandoverPhotos(db: DatabaseAdapter, input: HandoverInput, photos?: PhotoStore): Promise<HandoverPhotoValidation> {
  const candidates = [input.signatureRef]
  for (const item of input.items) {
    const unit = await getItemUnitById(db, item.itemUnitId)
    if (unit) candidates.push(unit.photoEvidenceRef, ...unit.photoRefs)
  }
  candidates.push(...(await listPhotoLog(db)).filter((entry) => entry.projectId === input.projectId).map((entry) => entry.photoEvidenceRef))
  const references = [...new Set(candidates.filter((reference): reference is string => !!reference))]
  const verified = new Set<string>(), failures = new Map<string, unknown>()
  let readable: string[]
  try {
    const ownership = references.length ? await db.transaction((tx) => protectEvidenceReferences(tx, references, true)) : { owned: [], retired: [] }
    readable = ownership.owned
    for (const ref of ownership.retired) failures.set(ref, new PhotoReferenceUnavailableError())
  } catch (error) {
    for (const ref of references) failures.set(ref, error)
    return { verified, failures }
  }
  let next = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([Promise.all(Array.from({ length: Math.min(4, readable.length) }, async () => {
      while (next < readable.length) {
        const reference = readable[next++]
        try {
          if (!photos || !await photos.read(reference)) throw new RequestError('Original handover photo is unavailable. Restore the photo or refresh the handover before completing.', 409)
          verified.add(reference)
        } catch (error) { failures.set(reference, error) }
      }
    })), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Original photo validation timed out.')), 10_000)
      timer.unref()
    })])
  } catch (error) { for (const ref of references) if (!verified.has(ref) && !failures.has(ref)) failures.set(ref, error) }
  finally { if (timer) clearTimeout(timer) }
  // In-flight timeout reads cannot alter the actual locked capture's validation facts.
  return { verified: new Set(verified), failures: new Map(failures) }
}

async function includesValuablePhysicalReturn(db: DatabaseAdapter, input: HandoverInput): Promise<boolean> {
  const ids = input.items.filter((item) => item.action === 'Return to stock' || item.action === 'Retire / Dispose').map((item) => item.itemUnitId)
  return ids.length > 0 && !!await db.queryOne(`SELECT id FROM item_units WHERE is_valuable AND assigned_project_id = ? AND id IN (${ids.map(() => '?').join(',')}) LIMIT 1`, [input.projectId, ...ids])
}

/** Caller holds all selected unit rows. Capture before applying closeout edits. */
export async function prepareHandoverEvidence(tx: DatabaseAdapter, input: HandoverInput, verifiedReferences: HandoverPhotoValidation) {
  await tx.query('SELECT id FROM photo_log WHERE project_id = ? ORDER BY id FOR UPDATE', [input.projectId])
  const photoLog = (await listPhotoLog(tx)).filter((entry) => entry.projectId === input.projectId)
  const units: HandoverEvidence['units'] = []
  for (const item of input.items) {
    const original = await getItemUnitById(tx, item.itemUnitId)
    if (!original) throw new RequestError('Unit changed. Refresh the handover.', 409)
    const lastCheck = await tx.queryOne("SELECT payload FROM kit_checks WHERE unit_id = ? ORDER BY payload->>'entryTime' DESC LIMIT 1", [original.id])
    const kitCheck = lastCheck?.payload as KitCheck | undefined
    units.push({ unitId: original.id, original, recovered: null, checklistAnswers: kitCheck?.answers ?? null, kitCheck: kitCheck ?? null,
      entered: { serialId: item.serialId !== undefined ? item.serialId : original.serialId,
        auditDate: item.auditDate !== undefined ? item.auditDate : original.auditDate,
        remarks: item.remarks !== undefined ? item.remarks : original.remarks } })
  }
  const references = [...new Set([input.signatureRef, ...photoLog.map((entry) => entry.photoEvidenceRef),
    ...units.flatMap(({ original }) => [original!.photoEvidenceRef, ...original!.photoRefs])].filter((ref): ref is string => !!ref))].sort()
  const physicalReturn = await includesValuablePhysicalReturn(tx, input)
  const ownership = await protectEvidenceReferences(tx, references, physicalReturn)
  if (references.some((reference) => !verifiedReferences.verified.has(reference)) && !physicalReturn) {
    const failed = references.find((ref) => verifiedReferences.failures.has(ref))
    if (failed) throw verifiedReferences.failures.get(failed)
    throw new RequestError('Handover photos changed. Refresh the handover before completing.', 409)
  }
  const unavailablePhotoRefs = references.filter((ref) => !verifiedReferences.verified.has(ref) || ownership.retired.includes(ref))
  return async (db: DatabaseAdapter, id: number): Promise<void> => {
    for (const entry of units) {
      const completed = await db.queryOne('SELECT payload FROM kit_checks WHERE unit_id = ? AND request_id = ?', [entry.unitId, input.movement?.requestId ?? ''])
      if (completed) { entry.kitCheck = completed.payload as KitCheck; entry.checklistAnswers = entry.kitCheck.answers }
    }
    const handover = await getHandoverById(db, id)
    if (!handover) throw new Error('Handover disappeared during completion.')
    const clock = await db.queryOne('SELECT CURRENT_TIMESTAMP AS captured_at')
    const capturedAt = new Date(String(clock!.captured_at)).toISOString()
    const evidence: HandoverEvidence = { state: unavailablePhotoRefs.length ? 'pending' : 'captured', capturedAt, units, photoLog, ...(unavailablePhotoRefs.length ? { unavailablePhotoRefs } : {}) }
    await db.query('INSERT INTO handover_snapshots (handover_id, payload) VALUES (?, ?::jsonb)', [id, JSON.stringify({ ...handover, evidence })])
    for (const reference of ownership.owned) await db.query('INSERT INTO handover_snapshot_photos (handover_id, reference) VALUES (?, ?)', [id, reference])
  }
}
