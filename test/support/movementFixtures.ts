import { randomUUID } from 'node:crypto'
import type { ItemUnitWithDetails } from '../../src/shared/ipc'
import type { Locator } from 'playwright'

/** Old journeys choose explicit synthetic event facts while retaining their original assertions.
 * Only request inputs are constructed here; HTTP/application actions and responses remain real.
 */
export function movementFixtures(readUnits: () => Promise<ItemUnitWithDetails[]>) {
  const prepared = new Map<string, unknown>()
  let order = 1000
  const object = async (path: string, method: string, value: unknown): Promise<unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || 'movement' in value) return value
    const input = value as Record<string, unknown> & {
      assignedProjectId?: number | null; status?: string; date?: string; handoverDate?: string;
      unitIds?: number[]; items?: { itemUnitId: number }[]; dataBase64?: string; reconcileOnly?: boolean
    }
    const create = path === '/v1/item-units' && method === 'POST' && input.assignedProjectId !== null && input.status !== 'Retired-Damaged'
    const edit = /^\/v1\/item-units\/[1-9]\d*$/.test(path) && method === 'PUT'
    const bulk = path === '/v1/item-units/move' && method === 'POST'
    const handover = path === '/v1/handovers' && method === 'POST' && Array.isArray(input.items)
    const archive = /^\/v1\/projects\/[1-9]\d*\/status$/.test(path) && method === 'PATCH' && input.status === 'completed'
    const workbook = path === '/v1/workbooks/import' && method === 'POST' && typeof input.dataBase64 === 'string' && input.dataBase64.length < 1_000_000 && !input.reconcileOnly
    if (!create && !edit && !bulk && !handover && !archive && !workbook) return value
    const key = JSON.stringify([path, method, value])
    if (prepared.has(key)) return prepared.get(key)
    const units = create ? [] : await readUnits()
    const unit = edit ? units.find((u) => u.id === Number(path.split('/').at(-1))) : undefined
    if (edit && (!unit || (input.status === 'Retired-Damaged' ? null : input.assignedProjectId) === unit.assignedProjectId)) return value
    const event = { requestId: randomUUID(), eventDate: create ? '2026-11-01' : input.date ?? input.handoverDate ?? '2026-11-05', eventOrder: ++order,
      assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' }
    const selected = bulk ? input.unitIds! : handover ? input.items!.map((i: { itemUnitId: number }) => i.itemUnitId) : archive ? units.filter((u) => u.assignedProjectId === Number(path.split('/')[3])).map((u) => u.id) : units.map((u) => u.id)
    const movement = create || edit ? { ...event, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } : { ...event,
      sources: selected.map((unitId: number) => { const unit = units.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) }
    const result = { ...input, movement }
    prepared.set(key, result)
    return result
  }
  return { object, text: async (path: string, method: string, text?: string) => {
    if (text === undefined || text.length > 1_000_000) return text
    let value: unknown
    try { value = JSON.parse(text) } catch { return text }
    return JSON.stringify(await object(path, method, value))
  } }
}

let nextUiOrder = 100
export async function fillMovementFixture(container: Locator, date = '2026-11-05'): Promise<void> {
  const dateField = container.getByLabel('Event date', { exact: true })
  if (await dateField.isVisible()) await dateField.fill(date)
  await container.getByLabel('Event order', { exact: true }).fill(String(nextUiOrder++))
  await container.getByLabel('Assigned by name', { exact: true }).fill('Synthetic responsible person')
}
