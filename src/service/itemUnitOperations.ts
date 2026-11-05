import type { DatabaseAdapter } from '../main/db/adapter'
import { deleteItemUnit, getItemUnitById, updateItemUnit } from '../main/db/repositories/itemUnits'
import type { ItemUnitDeleteResult, ItemUnitInput, ItemUnitSaveResult } from '../shared/ipc'
import { RequestError } from './request'

/** Keep the saved unit and its photo delta in one operation and transaction. */
export async function saveItemUnit(db: DatabaseAdapter, id: number, input: ItemUnitInput): Promise<ItemUnitSaveResult> {
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
    const previous = await getItemUnitById(tx, id)
    if (!previous) throw new RequestError('Item unit not found. Refresh the unit list and try again.', 404)
    const unit = await updateItemUnit(tx, id, input)
    const kept = new Set(unit.photoRefs)
    return { unit, removedPhotoRefs: previous.photoRefs.filter((ref) => !kept.has(ref)) }
  })
}

export async function removeItemUnit(db: DatabaseAdapter, id: number): Promise<ItemUnitDeleteResult> {
  return db.transaction(async (tx) => {
    await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
    const previous = await getItemUnitById(tx, id)
    if (!previous) return { removedPhotoRefs: [] }
    await deleteItemUnit(tx, id)
    const refs = new Set(previous.photoRefs)
    if (previous.photoEvidenceRef) refs.add(previous.photoEvidenceRef)
    return { removedPhotoRefs: [...refs] }
  })
}
