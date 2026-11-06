import type { IncomingMessage } from 'node:http'
import type { PhoneAssignmentInput } from '../shared/ipc'
import { getItemUnitById, updateItemUnit, moveUnits } from '../main/db/repositories/itemUnits'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'
import { readAssignmentInput } from './unitStayRequest'
import { appendUnitMovement, assertUnitSource, resolveUnitPerson } from './unitStayOperations'
import { unitOperation } from './unitOperation'
import type { UserManagementConfig } from './userManagement'
import type { PhotoStore } from './photoStore'

/** Narrow mutation reuses Ticket 12 transactions/receipts and movement enforcement.
 * appendUnitMovement enforces checked Ticket 21 valuable checks and holds.
 */
export function resolvePhoneAssignment(request: IncomingMessage, provider?: UserManagementConfig, now: () => number = Date.now, photos?: PhotoStore): ServiceOperation | null {
  const match = /^\/v1\/item-units\/([1-9]\d*)\/assignment$/.exec(request.url ?? '')
  if (request.method !== 'POST' || !match) return null
  const id = readQueryId(match[1])
  return { kind: 'phone.assignment', successStatus: 200, execute: async (db, actor) => {
    const value = await readJson(request) as PhoneAssignmentInput
    if (!value || typeof value.serialId !== 'string' || !value.serialId || !Number.isSafeInteger(value.toProjectId) || value.toProjectId < 1 ||
      !(value.optionalPhotoRef === null || typeof value.optionalPhotoRef === 'string' && /^photo-\d+-[a-f0-9]{32}\.(png|jpe?g|gif|webp|bmp)$/.test(value.optionalPhotoRef))) throw new RequestError('Choose an existing Serial/ID, active project and optional managed photo.')
    const input: PhoneAssignmentInput = { serialId: value.serialId, toProjectId: value.toProjectId, optionalPhotoRef: value.optionalPhotoRef, movement: readAssignmentInput(value.movement) }
    return unitOperation(db, `phone.assignment:${id}`, input.movement.requestId, input, async (tx, person) => {
      await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
      const unit = await getItemUnitById(tx, id)
      if (!unit || unit.serialId !== input.serialId || unit.removedFromInventory) throw new RequestError('Unit identity changed. Refresh before saving.', 409)
      if (unit.status === 'Retired-Damaged') throw new RequestError('Retired units cannot be assigned.', 409)
      assertUnitSource(unit, input.movement)
      if (unit.assignedProjectId === input.toProjectId) return unit
      await appendUnitMovement(tx, id, input.toProjectId, input.movement, actor, person, now)
      await moveUnits(tx, { unitIds: [id], toProjectId: input.toProjectId, date: input.movement.eventDate,
        transferredBy: person.name, authorizedBy: null, notes: input.movement.reason || null })
      const refs = input.optionalPhotoRef && !unit.photoRefs.includes(input.optionalPhotoRef) ? [...unit.photoRefs, input.optionalPhotoRef] : unit.photoRefs
      return updateItemUnit(tx, id, { ...unit, status: 'In Use', assignedProjectId: input.toProjectId, photoRefs: refs, photoEvidenceRef: refs[0] ?? null })
    }, { prepare: async () => {
      const person = await resolveUnitPerson(input.movement.assignedBy, provider)
      if (input.optionalPhotoRef && (!photos || !await photos.read(input.optionalPhotoRef))) throw new RequestError('Optional photo original is unavailable. Restore or replace it before saving.', 409)
      return person
    }, replay: async tx => {
      const unit = await getItemUnitById(tx, id)
      if (!unit) throw new RequestError('Unit no longer available. Refresh before saving.', 409)
      return unit
    } })
  } }
}
