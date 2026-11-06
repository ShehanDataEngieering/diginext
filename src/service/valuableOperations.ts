import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { ValuableUnit, KitMoveInput, KitCheckInput, KitChecklistInput, KitCheck, ProviderPrincipal, KitHold } from '../shared/ipc'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'
import { HISTORY_SELECT, historyFromRow, civilToday, appendUnitMovement, resolveUnitPerson } from './unitStayOperations'
import { readAssignmentInput } from './unitStayRequest'
import { getKitChecklist, assertNoKitHold, insertKitCheck, kitFacts } from './kitChecks'
import { lockKitCapabilities, kitCapabilities, requireKitReviewer, verifyActiveKitActor } from './kitAuthority'
import type { UserManagementConfig } from './userManagement'
import type { PhotoStore } from './photoStore'
import { protectPhotoReferences } from '../main/db/repositories/photoObjects'
import { getItemUnitById, moveUnits } from '../main/db/repositories/itemUnits'
import { unitOperation } from './unitOperation'

/** One MVCC query batches all historical and kit projections, including removed kits. */
async function readValuableUnits(db: DatabaseAdapter, now: () => number, id?: number): Promise<ValuableUnit[]> {
  const { rows } = await db.query(`WITH history AS (${HISTORY_SELECT}
    WHERE NOT u.is_removed OR u.is_valuable OR EXISTS (SELECT 1 FROM kit_checks k WHERE k.unit_id = u.id))
    SELECT h.*,
      COALESCE((SELECT jsonb_agg(payload ORDER BY payload->>'entryTime', request_id) FROM kit_checks WHERE unit_id = h.id), '[]'::jsonb) AS checks,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'unitId', unit_id, 'requestId', request_id, 'reasons', reasons, 'entryActor', entry_actor, 'entryTime', entry_time) ORDER BY id) FROM kit_holds kh WHERE unit_id = h.id AND NOT EXISTS (SELECT 1 FROM kit_release_events r WHERE r.hold_id = kh.id)), '[]'::jsonb) AS holds,
      COALESCE((SELECT jsonb_agg(payload ORDER BY id) FROM kit_release_events WHERE unit_id = h.id), '[]'::jsonb) AS releases,
      COALESCE((SELECT jsonb_agg(payload ORDER BY id) FROM kit_corrections WHERE unit_id = h.id), '[]'::jsonb) AS kit_corrections,
      COALESCE((SELECT jsonb_build_object('version', version, 'components', components) FROM kit_checklist_versions WHERE unit_id = h.id ORDER BY version DESC LIMIT 1), '{"version":0,"components":[]}'::jsonb) AS checklist,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('version', version, 'components', components) ORDER BY version) FROM kit_checklist_versions WHERE unit_id = h.id), '[]'::jsonb) AS checklist_versions
    FROM history h ${id === undefined ? '' : 'WHERE h.id = ?'} ORDER BY h.id`, id === undefined ? [] : [id])
  const today = civilToday(now)
  return rows.map((row) => ({ history: historyFromRow(row, today), valuable: row.is_valuable === true,
    checklist: row.checklist as ValuableUnit['checklist'], checklistVersions: row.checklist_versions as ValuableUnit['checklistVersions'], checks: row.checks as KitCheck[], holds: row.holds as KitHold[], releases: row.releases as ValuableUnit['releases'], corrections: row.kit_corrections as ValuableUnit['corrections'] }))
}
export async function getValuableUnit(db: DatabaseAdapter, id: number, now: () => number): Promise<ValuableUnit> {
  const unit = (await readValuableUnits(db, now, id))[0]
  if (!unit) throw new RequestError('Unit not found.', 404)
  return unit
}

export function readKitCheckInput(value: unknown, physicalReturn: boolean): KitCheckInput {
  const input = value as KitCheckInput
  if (!input || !Number.isSafeInteger(input.checklistVersion) || input.checklistVersion < 0 ||
      !Array.isArray(input.photoRefs) || input.photoRefs.length > 20 || !input.photoRefs.every((r) => typeof r === 'string' && /^photo-\d+-[a-f0-9]{32}\.(png|jpe?g|gif|webp|bmp)$/.test(r)) || new Set(input.photoRefs).size !== input.photoRefs.length ||
      typeof input.overviewConfirmed !== 'boolean' || !Array.isArray(input.answers) || input.answers.length > 100 ||
      !input.answers.every((a) => a && typeof a.component === 'string' && ['present', 'missing', 'damaged', 'unchecked'].includes(a.status)) ||
      new Set(input.answers.map((a) => a.component)).size !== input.answers.length ||
      !(input.exceptionReason === null || typeof input.exceptionReason === 'string' && (physicalReturn || input.exceptionReason.trim().length > 0) && input.exceptionReason.length <= 2000)) throw new RequestError('Supply the current checklist, component statuses and managed overview photos. An exception requires a reason.')
  return { checklistVersion: input.checklistVersion, photoRefs: [...input.photoRefs], overviewConfirmed: input.overviewConfirmed,
    answers: input.answers.map((a) => ({ component: a.component, status: a.status })), exceptionReason: input.exceptionReason?.trim() ?? null }
}
function snapshotRefs(check: Pick<KitCheck, 'original' | 'photoRefs'>): string[] {
  return [...new Set([...check.photoRefs, ...check.original.photoRefs, check.original.photoEvidenceRef].filter((r): r is string => !!r))].sort()
}
export function resolveValuableOperation(request: IncomingMessage, now: () => number = Date.now, provider?: UserManagementConfig, authority?: ProviderPrincipal, photos?: PhotoStore): ServiceOperation | null {
  const path = request.url?.split('?')[0]
  if (path === '/v1/valuable-units' && request.method === 'GET') return { kind: 'valuable.list', successStatus: 200, execute: (db) => readValuableUnits(db, now) }

  const match = /^\/v1\/valuable-units\/([1-9]\d*)(?:\/(checklist|move))?$/.exec(path ?? '')
  if (!match) return null
  const id = readQueryId(match[1])
  if (!match[2] && request.method === 'GET') return { kind: 'valuable.get', successStatus: 200, execute: (db) => getValuableUnit(db, id, now) }
  if (match[2] === 'checklist' && request.method === 'POST') return { kind: 'valuable.checklist', successStatus: 200, execute: async (db, actor, principal) => {
    const verified = await verifyActiveKitActor(db, principal, provider)
    const input = await readJson(request) as KitChecklistInput
    if (!input || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 || !Array.isArray(input.components) || input.components.length < 1 || input.components.length > 100 ||
        !input.components.every((c) => typeof c === 'string' && c.trim().length > 0 && c.length <= 200) || new Set(input.components.map((c) => c.trim())).size !== input.components.length) throw new RequestError('Enter a distinct expected component on each line and the current checklist version.')
    return db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
      await lockKitCapabilities(tx)
      await requireKitReviewer(tx, verified, authority)
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const state = await getValuableUnit(tx, id, now)
      if (state.checklist.version !== input.expectedVersion) throw new RequestError('Checklist changed. Refresh before saving.', 409)
      await tx.query('INSERT INTO kit_checklist_versions (unit_id, version, components, entry_actor, actor_principal) VALUES (?, ?, ?::jsonb, ?, ?::jsonb)', [id, input.expectedVersion + 1, JSON.stringify(input.components.map((c) => c.trim())), actor, JSON.stringify(verified)])
      return getValuableUnit(tx, id, now)
    })
  } }
  if (match[2] === 'move' && request.method === 'POST') return { kind: 'valuable.move', successStatus: 200, execute: async (db, actor, principal) => {
    const raw = await readJson(request) as KitMoveInput
    if (!raw || !(raw.toProjectId === null || Number.isSafeInteger(raw.toProjectId) && raw.toProjectId > 0)) throw new RequestError('Choose a valid destination.')
    const input: KitMoveInput = { movement: readAssignmentInput(raw.movement), toProjectId: raw.toProjectId, check: readKitCheckInput(raw.check, raw.toProjectId === null) }
    const event = input.movement
    return unitOperation(db, `valuable.move:${id}`, event.requestId, input, async (tx, prepared) => {
      await lockKitCapabilities(tx)
      let approveException = false
      if (input.check.exceptionReason !== null) {
        if (input.toProjectId !== null) {
          await requireKitReviewer(tx, prepared.verified!, authority)
          approveException = true
        } else if (input.check.exceptionReason && prepared.verified) {
          approveException = (await kitCapabilities(tx, prepared.verified, authority)).canReview
        }
      }
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const original = await getItemUnitById(tx, id)
      if (!original || original.removedFromInventory || original.status === 'Retired-Damaged') throw new RequestError('Choose a current usable inventory unit.', 409)
      const flag = await tx.queryOne('SELECT is_valuable FROM item_units WHERE id = ?', [id])
      if (!flag?.is_valuable) throw new RequestError('Mark this individual unit valuable before using its kit check.')
      const checklist = await getKitChecklist(tx, id)
      const checklistChanged = checklist.version !== input.check.checklistVersion || input.check.answers.some((a) => !checklist.components.includes(a.component))
      if (checklistChanged && input.toProjectId !== null) throw new RequestError('Checklist changed. Refresh and answer the current components.', 409)
      const actualReferences = snapshotRefs({ original, photoRefs: input.check.photoRefs })
      for (const ref of actualReferences) {
        if (!prepared.references.has(ref) && !prepared.unavailable.has(ref)) {
          if (input.toProjectId !== null && input.check.exceptionReason === null) throw new RequestError('Original photos changed. Refresh before saving the check.', 409)
          prepared.unavailable.add(ref)
        }
      }
      const clock = await tx.queryOne('SELECT CURRENT_TIMESTAMP AS entered')
      const entryTime = new Date(String(clock!.entered)).toISOString()
      const check: KitCheck = { requestId: event.requestId, unitId: id, movement: { ...event, assignedBy: prepared.person }, toProjectId: input.toProjectId, original, checklist,
        photoRefs: input.check.photoRefs, overviewConfirmed: input.check.overviewConfirmed, ...kitFacts(checklist, input.check),
        submittedCheck: input.check, unavailablePhotoRefs: [...prepared.unavailable],
        exception: !approveException ? null : { reason: input.check.exceptionReason!, actor, principal: { issuer: prepared.verified!.issuer, subject: prepared.verified!.subject }, entryTime },
        entryActor: actor, entryPrincipal: principal ?? null, entryTime }
      if (input.check.exceptionReason !== null && !approveException && (!check.complete || check.problems.length > 0)) { check.missingFacts.push('Requested exception was not approved'); check.complete = false }
      if (checklistChanged) { check.missingFacts.push('Checklist changed since capture'); check.complete = false }
      if (prepared.unavailable.size) { check.missingFacts.push('Original photos unavailable: restore evidence for review'); check.complete = false }
      await insertKitCheck(tx, check)
      await appendUnitMovement(tx, id, input.toProjectId, event, actor, prepared.person, now)
      await moveUnits(tx, { unitIds: [id], toProjectId: input.toProjectId, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null })
      return getValuableUnit(tx, id, now)
    }, { prepare: async () => {
      let verified: Awaited<ReturnType<typeof verifyActiveKitActor>> | null = null
      if (input.check.exceptionReason !== null) {
        try { verified = await verifyActiveKitActor(db, principal, provider) }
        catch (error) { if (input.toProjectId !== null) throw error }
      }
      const person = await resolveUnitPerson(event.assignedBy, provider)
      const original = await getItemUnitById(db, id)
      if (!original) throw new RequestError('Unit not found.', 404)
      const references = snapshotRefs({ original, photoRefs: input.check.photoRefs })
      const available = new Set<string>(), unavailable = new Set<string>()
      // Validation never holds the assignment lock. Physical return records a pending
      // check when Storage is unavailable; outgoing operations retain fail-closed validation.
      let next = 0
      await Promise.all(Array.from({ length: Math.min(4, references.length) }, async () => {
        while (next < references.length) {
          const reference = references[next++]
          try {
            await db.transaction((tx) => protectPhotoReferences(tx, [reference]))
            if (!photos || !await photos.read(reference)) throw new Error('Original unavailable')
            available.add(reference)
          } catch (error) {
            if (input.toProjectId !== null && input.check.exceptionReason === null) throw new RequestError('Original kit photo is unavailable. Restore or replace it before saving.', 409)
            unavailable.add(reference)
          }
        }
      }))
      return { person, verified, references: available, unavailable }

    } })
  } }
  if (!match[2] && request.method === 'PUT') return { kind: 'valuable.set', successStatus: 200, execute: async (db) => {
    const input = await readJson(request) as { valuable: boolean; expectedRevision: number }
    if (!input || typeof input.valuable !== 'boolean' || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) throw new RequestError('Choose a unit and its current revision.')
    return db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const current = await getValuableUnit(tx, id, now)
      if (current.history.revision !== input.expectedRevision || current.history.unit.removedFromInventory) throw new RequestError('Unit changed. Refresh before marking it valuable.', 409)
      if (!input.valuable) {
        await assertNoKitHold(tx, id)
        if (current.history.unit.assignedProjectId !== null) throw new RequestError('Return the valuable unit before removing its designation.', 409)
      }
      await tx.query('UPDATE item_units SET is_valuable = ? WHERE id = ?', [input.valuable, id])
      return getValuableUnit(tx, id, now)
    })
  } }
  return null
}
