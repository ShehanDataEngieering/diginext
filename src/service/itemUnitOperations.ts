import type { DatabaseAdapter } from '../main/db/adapter'
import { deleteItemUnit, getItemUnitById, updateItemUnit } from '../main/db/repositories/itemUnits'
import type { AssignedBy, ItemUnitDeleteResult, ItemUnitInput, ItemUnitSaveResult } from '../shared/ipc'
import { unitOperation } from './unitOperation'
import { appendUnitMovement, assertUnitSource, resolveUnitPerson } from './unitStayOperations'
import type { UserManagementConfig } from './userManagement'
import { RequestError } from './request'

/** Keep the saved unit and its photo delta in one operation and transaction. */
export async function saveItemUnit(db: DatabaseAdapter, id: number, input: ItemUnitInput, actor: string, provider?: UserManagementConfig, now: () => number = Date.now): Promise<ItemUnitSaveResult> {
  const save = async (tx: DatabaseAdapter, person?: AssignedBy): Promise<ItemUnitSaveResult> => {
    await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
    const previous = await getItemUnitById(tx, id)
    if (!previous || previous.removedFromInventory) throw new RequestError('Item unit not found. Refresh the unit list and try again.', 404)
    if (input.movement) assertUnitSource(previous, input.movement)
    const target = input.status === 'Retired-Damaged' ? null : input.assignedProjectId
    if (target !== previous.assignedProjectId) await appendUnitMovement(tx, id, target, input.movement, actor, person, now)
    const unit = await updateItemUnit(tx, id, input)
    const kept = new Set(unit.photoRefs)
    return { unit, removedPhotoRefs: previous.photoRefs.filter((ref) => !kept.has(ref)) }
  }
  return input.movement ? unitOperation(db, `units.update:${id}`, input.movement.requestId, input, save,
    { prepare: () => resolveUnitPerson(input.movement!.assignedBy, provider) }) : db.transaction(save)
}

export async function removeItemUnit(db: DatabaseAdapter, id: number): Promise<ItemUnitDeleteResult> {
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
    const previous = await getItemUnitById(tx, id)
    if (!previous || previous.removedFromInventory) return { removedPhotoRefs: [] }
    if (previous.assignedProjectId !== null) throw new RequestError('Return this unit with actual movement details before removing it.', 409)
    await deleteItemUnit(tx, id)
    const refs = new Set(previous.photoRefs)
    if (previous.photoEvidenceRef) refs.add(previous.photoEvidenceRef)
    return { removedPhotoRefs: [...refs] }
  })
}
