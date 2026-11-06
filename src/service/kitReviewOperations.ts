import { reviewKitComponents } from '../shared/kitReview'
import type { PhotoStore } from './photoStore'
import { protectPhotoReferences } from '../main/db/repositories/photoObjects'
import { kitFacts } from './kitChecks'
import { isDeepStrictEqual } from 'node:util'
import type { IncomingMessage } from 'node:http'
import type { KitReleaseInput, KitRelease, ProviderPrincipal } from '../shared/ipc'
import type { ServiceOperation } from './operation'
import type { UserManagementConfig } from './userManagement'
import { readJson, readQueryId, RequestError } from './request'
import { verifyActiveKitActor, lockKitCapabilities, requireKitReviewer } from './kitAuthority'
import { getValuableUnit, readKitCheckInput } from './valuableOperations'

export function resolveKitReviewOperation(request: IncomingMessage, now: () => number = Date.now, provider?: UserManagementConfig, authority?: ProviderPrincipal, photos?: PhotoStore): ServiceOperation | null {
  const match = /^\/v1\/valuable-units\/([1-9]\d*)\/release$/.exec(request.url?.split('?')[0] ?? '')
  if (!match || request.method !== 'POST') return null
  const id = readQueryId(match[1])
  return { kind: 'valuable.release', successStatus: 200, execute: async (db, actor, principal) => {
    const verified = await verifyActiveKitActor(db, principal, provider)
    const raw = await readJson(request) as KitReleaseInput
    if (!raw || typeof raw.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(raw.requestId) || !Number.isSafeInteger(raw.holdId) || raw.holdId < 1 ||
        !Number.isSafeInteger(raw.expectedRevision) || raw.expectedRevision < 0 || !['as-is', 'restored'].includes(raw.decision) || (raw.expectedCorrectionVersion !== undefined && (!Number.isSafeInteger(raw.expectedCorrectionVersion) || raw.expectedCorrectionVersion < 0)) ||
        typeof raw.reason !== 'string' || !raw.reason.trim() || raw.reason.length > 2000 || typeof raw.condition !== 'string' || !raw.condition.trim() || raw.condition.length > 4000) throw new RequestError('Choose the held unit and record the release reason and reviewed condition.')
    const input = { requestId: raw.requestId, holdId: raw.holdId, expectedRevision: raw.expectedRevision, decision: raw.decision, reason: raw.reason.trim(), condition: raw.condition.trim(), expectedCorrectionVersion: raw.expectedCorrectionVersion ?? 0, restoration: raw.restoration == null ? null : readKitCheckInput(raw.restoration, false) }
    if (input.decision === 'restored' && (!input.restoration || input.restoration.exceptionReason !== null)) throw new RequestError('Restored release requires new complete usable evidence without an exception.')
    if (input.decision === 'as-is' && input.restoration) throw new RequestError('Choose either restored evidence or acceptance as-is.')
    const payload = { unitId: id, input, principal: { issuer: verified.issuer, subject: verified.subject } }
    const recorded = await db.queryOne('SELECT request_payload FROM kit_release_events WHERE request_id = ?', [input.requestId])
    if (!recorded) for (const ref of input.restoration?.photoRefs ?? []) {
      await db.transaction((tx) => protectPhotoReferences(tx, [ref]))
      if (!photos || !await photos.read(ref)) throw new RequestError('Restored overview photo is unavailable.', 409)
    }
    return db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
      await lockKitCapabilities(tx)
      await requireKitReviewer(tx, verified, authority)
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const state = await getValuableUnit(tx, id, now)
      const prior = await tx.queryOne('SELECT request_payload FROM kit_release_events WHERE request_id = ?', [input.requestId])
      if (prior) {
        if (!isDeepStrictEqual(prior.request_payload, payload)) throw new RequestError('Request ID already used for different review details.', 409)
        return state
      }
      const hold = state.holds.find((h) => h.id === input.holdId)
      if (!hold || state.history.revision !== input.expectedRevision) throw new RequestError('Hold or unit changed. Refresh and review the current evidence.', 409)
      if (state.corrections.filter((c) => c.checkRequestId === hold.requestId).length !== input.expectedCorrectionVersion) throw new RequestError('Check corrections changed. Refresh and review them before release.', 409)
      const original = state.checks.find((c) => c.requestId === hold.requestId)!
      const restorationChecklist = input.restoration ? { version: state.checklist.version, components: reviewKitComponents(state, original) } : null
      if (input.restoration && restorationChecklist) {
        const facts = kitFacts(restorationChecklist, input.restoration)
        if (input.restoration.checklistVersion !== state.checklist.version || !facts.complete || facts.problems.length || input.restoration.answers.some((a) => !restorationChecklist.components.includes(a.component))) throw new RequestError('Restored release requires a current overview and every original and current component present and usable.', 409)
        await protectPhotoReferences(tx, input.restoration.photoRefs)
      }
      const clock = await tx.queryOne('SELECT CURRENT_TIMESTAMP AS entered')
      const release: KitRelease = { ...input, restorationChecklist, checkRequestId: hold.requestId, entryActor: actor, entryPrincipal: payload.principal, entryTime: new Date(String(clock!.entered)).toISOString() }
      const event = await tx.queryOne('INSERT INTO kit_release_events (request_id, request_payload, unit_id, hold_id, payload) VALUES (?, ?::jsonb, ?, ?, ?::jsonb) RETURNING id', [input.requestId, JSON.stringify(payload), id, hold.id, JSON.stringify(release)])
      for (const ref of input.restoration?.photoRefs ?? []) await tx.query('INSERT INTO kit_release_photos (release_id, reference) VALUES (?, ?)', [event!.id, ref])
      return getValuableUnit(tx, id, now)
    })
  } }
}
