import { isDeepStrictEqual } from 'node:util'
import type { IncomingMessage } from 'node:http'
import type { KitCheck, KitCorrectionInput, KitCorrection } from '../shared/ipc'
import type { ServiceOperation } from './operation'
import type { UserManagementConfig } from './userManagement'
import type { PhotoStore } from './photoStore'
import { readJson, readQueryId, RequestError } from './request'
import { verifyActiveKitActor, lockKitCapabilities, requireCurrentKitActor } from './kitAuthority'
import { getValuableUnit } from './valuableOperations'
import { protectPhotoReferences } from '../main/db/repositories/photoObjects'

export function resolveKitCorrectionOperation(request: IncomingMessage, now: () => number = Date.now, provider?: UserManagementConfig, photos?: PhotoStore): ServiceOperation | null {
  const match = /^\/v1\/valuable-units\/([1-9]\d*)\/corrections$/.exec(request.url?.split('?')[0] ?? '')
  if (!match || request.method !== 'POST') return null
  const id = readQueryId(match[1])
  return { kind: 'valuable.correction', successStatus: 200, execute: async (db, actor, principal) => {
    const verified = await verifyActiveKitActor(db, principal, provider)
    const raw = await readJson(request) as KitCorrectionInput
    if (!raw || typeof raw.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(raw.requestId) || typeof raw.checkRequestId !== 'string' ||
        !Number.isSafeInteger(raw.expectedVersion) || raw.expectedVersion < 0 ||
        typeof raw.reason !== 'string' || !raw.reason.trim() || raw.reason.length > 2000 || typeof raw.condition !== 'string' || !raw.condition.trim() || raw.condition.length > 4000 ||
        !Array.isArray(raw.answers) || raw.answers.length > 100 || !raw.answers.every((a) => a && typeof a.component === 'string' && ['present', 'missing', 'damaged', 'unchecked'].includes(a.status)) || new Set(raw.answers.map((a) => a.component)).size !== raw.answers.length ||
        !Array.isArray(raw.photoRefs) || raw.photoRefs.length > 20 || !raw.photoRefs.every((r) => typeof r === 'string' && /^photo-\d+-[a-f0-9]{32}\.(png|jpe?g|gif|webp|bmp)$/.test(r)) || new Set(raw.photoRefs).size !== raw.photoRefs.length) throw new RequestError('Choose the original check, current correction version, reason and corrected condition.')
    const input: KitCorrectionInput = { requestId: raw.requestId, checkRequestId: raw.checkRequestId, expectedVersion: raw.expectedVersion, reason: raw.reason.trim(), condition: raw.condition.trim(), photoRefs: [...raw.photoRefs], answers: raw.answers.map((a) => ({ component: a.component, status: a.status })) }
    const payload = { unitId: id, input, principal: { issuer: verified.issuer, subject: verified.subject } }
    // Provider/Storage I/O never runs under the commit locks. A recorded retry needs no photo re-read.
    const prior = await db.queryOne('SELECT request_payload FROM kit_corrections WHERE request_id = ?', [input.requestId])
    if (!prior) for (const ref of input.photoRefs) {
      await db.transaction((tx) => protectPhotoReferences(tx, [ref]))
      if (!photos || !await photos.read(ref)) throw new RequestError('Correction photo is unavailable. Restore or replace it before saving.', 409)
    }
    return db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
      await lockKitCapabilities(tx)
      await requireCurrentKitActor(tx, verified)
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const state = await getValuableUnit(tx, id, now)
      const saved = await tx.queryOne('SELECT request_payload FROM kit_corrections WHERE request_id = ?', [input.requestId])
      if (saved) {
        if (!isDeepStrictEqual(saved.request_payload, payload)) throw new RequestError('Request ID already used for different correction details.', 409)
        return state
      }
      const original = state.checks.find((c) => c.requestId === input.checkRequestId) as KitCheck | undefined
      const versions = state.corrections.filter((c) => c.checkRequestId === input.checkRequestId)
      if (!original || versions.length !== input.expectedVersion) throw new RequestError('Original check or correction version changed. Refresh before appending.', 409)
      if (input.answers.some((a) => !original.checklist.components.includes(a.component))) throw new RequestError('Correct answers against the original checklist components.')
      await protectPhotoReferences(tx, input.photoRefs)
      const clock = await tx.queryOne('SELECT CURRENT_TIMESTAMP AS entered')
      const correction: KitCorrection = { ...input, version: versions.length + 1, entryActor: actor, entryPrincipal: payload.principal, entryTime: new Date(String(clock!.entered)).toISOString() }
      const event = await tx.queryOne('INSERT INTO kit_corrections (request_id, request_payload, unit_id, check_request_id, payload) VALUES (?, ?::jsonb, ?, ?, ?::jsonb) RETURNING id', [input.requestId, JSON.stringify(payload), id, input.checkRequestId, JSON.stringify(correction)])
      for (const ref of input.photoRefs) await tx.query('INSERT INTO kit_correction_photos (correction_id, reference) VALUES (?, ?)', [event!.id, ref])
      return getValuableUnit(tx, id, now)
    })
  } }
}
