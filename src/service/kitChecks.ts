import { protectEvidenceReferences } from '../main/db/repositories/photoObjects'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { KitCheck, KitChecklist, KitCheckInput, UnitAssignmentInput, ItemUnitWithDetails } from '../shared/ipc'
import { RequestError } from './request'

export async function getKitChecklist(db: DatabaseAdapter, id: number): Promise<KitChecklist> {
  const row = await db.queryOne('SELECT version, components FROM kit_checklist_versions WHERE unit_id = ? ORDER BY version DESC LIMIT 1', [id])
  return row ? { version: Number(row.version), components: row.components as string[] } : { version: 0, components: [] }
}
export async function assertNoKitHold(db: DatabaseAdapter, id: number): Promise<void> {
  if (await db.queryOne('SELECT id FROM kit_holds h WHERE unit_id = ? AND NOT EXISTS (SELECT 1 FROM kit_release_events r WHERE r.hold_id = h.id) LIMIT 1', [id])) throw new RequestError('Review Hold: this unit cannot be reassigned until an authorized reviewer explicitly releases it.', 409)
}
export function kitFacts(checklist: KitChecklist, input: KitCheckInput) {
  const answers = checklist.components.map((component) => ({ component, status: input.answers.find((a) => a.component === component)?.status ?? 'unchecked' as const }))
  const missingFacts = [
    ...(checklist.version === 0 ? ['Checklist not configured'] : []),
    ...(input.photoRefs.length === 0 ? ['Overview photo missing'] : []),
    ...(!input.overviewConfirmed ? ['Clear kit-and-parts overview not confirmed'] : []),
    ...answers.filter((a) => a.status === 'unchecked').map((a) => `Unchecked component: ${a.component}`)
  ]
  const problems = answers.filter((a) => a.status === 'missing' || a.status === 'damaged').map((a) => `${a.status}: ${a.component}`)
  return { answers, missingFacts, problems, complete: missingFacts.length === 0 }
}
export async function insertKitCheck(db: DatabaseAdapter, check: KitCheck): Promise<void> {
  const references = [...check.photoRefs, ...(check.submittedCheck?.photoRefs ?? []), ...(check.unavailablePhotoRefs ?? []), ...check.original.photoRefs, check.original.photoEvidenceRef]
  const ownership = await protectEvidenceReferences(db, references, check.toProjectId === null || check.exception !== null)
  check.retiredPhotoRefs = ownership.retired
  if (ownership.retired.length) {
    check.unavailablePhotoRefs = [...new Set([...(check.unavailablePhotoRefs ?? []), ...ownership.retired])].sort()
    check.complete = false
    check.missingFacts.push('Original photo deletion reserved before capture')
  }
  await db.query('INSERT INTO kit_checks (unit_id, request_id, payload) VALUES (?, ?, ?::jsonb)', [check.unitId, check.requestId, JSON.stringify(check)])
  for (const reference of ownership.owned) await db.query('INSERT INTO kit_check_photos (unit_id, request_id, reference) VALUES (?, ?, ?)', [check.unitId, check.requestId, reference])
}

/** Shared trusted movement hook: every existing assignment path reaches this boundary. */
export async function enforceKitMovement(db: DatabaseAdapter, unit: ItemUnitWithDetails, toProjectId: number | null, event: UnitAssignmentInput, actor: string): Promise<void> {
  if (toProjectId !== null) await assertNoKitHold(db, unit.id)
  const flag = await db.queryOne('SELECT is_valuable FROM item_units WHERE id = ?', [unit.id])
  if (flag?.is_valuable !== true) return
  const row = await db.queryOne('SELECT payload FROM kit_checks WHERE unit_id = ? AND request_id = ?', [unit.id, event.requestId])
  let check = row?.payload as KitCheck | undefined
  if (check && (check.movement.expectedRevision !== unit.movementRevision || check.movement.fromProjectId !== unit.assignedProjectId || check.toProjectId !== toProjectId || check.checklist.version !== (await getKitChecklist(db, unit.id)).version)) throw new RequestError('Kit check changed. Refresh before moving this unit.', 409)
  if (!check) {
    if (toProjectId !== null) throw new RequestError('A valuable outgoing or transfer requires its current condition check, overview photo and parts checklist.', 409)
    const checklist = await getKitChecklist(db, unit.id)
    const clock = await db.queryOne('SELECT CURRENT_TIMESTAMP AS entered')
    check = { requestId: event.requestId, unitId: unit.id, movement: event, toProjectId, original: unit, checklist,
      photoRefs: [], overviewConfirmed: false, ...kitFacts(checklist, { checklistVersion: checklist.version, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: null }),
      exception: null, entryActor: actor, entryPrincipal: null, entryTime: new Date(String(clock!.entered)).toISOString() }
    await insertKitCheck(db, check)
  }
  if (toProjectId !== null && (!check.complete || check.problems.length > 0) && !check.exception) throw new RequestError('A complete usable kit check or explicit reviewer-approved exception is required.', 409)
  if (toProjectId === null && (!check.complete || check.problems.length > 0)) {
    await db.query('INSERT INTO kit_holds (unit_id, request_id, reasons, entry_actor) VALUES (?, ?, ?::jsonb, ?)', [unit.id, event.requestId, JSON.stringify([...check.missingFacts, ...check.problems]), actor])
  }
}
