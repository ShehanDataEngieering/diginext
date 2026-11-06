import type { UnitHistory, UnitMovement, UnitCorrectionInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'
import { readUnit } from './inventoryResults'

function projectId(value: unknown): boolean {
  return value === null || typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}
function isMovement(value: UnitMovement): boolean {
  return !!value && Number.isSafeInteger(value.id) && value.id > 0 && typeof value.requestId === 'string' &&
    Number.isSafeInteger(value.expectedRevision) && value.expectedRevision >= 0 &&
    projectId(value.fromProjectId) && projectId(value.toProjectId) && (value.eventDate === null || typeof value.eventDate === 'string') &&
    Number.isSafeInteger(value.eventOrder) && value.eventOrder > 0 && typeof value.reason === 'string' &&
    (value.entryActor === null || typeof value.entryActor === 'string') && (value.entryTime === null || typeof value.entryTime === 'string') &&
    (value.assignedBy === null || !!value.assignedBy && typeof value.assignedBy.name === 'string' &&
    (value.assignedBy.kind === 'name' || value.assignedBy.kind === 'account' && typeof value.assignedBy.accountId === 'string'))
}
export function readHistory(value: unknown, id?: number): UnitHistory {
  const history = value as UnitHistory
  const invalid = () => new Error('Inventory service returned invalid unit history. Refresh and try again.')
  if (!history || typeof history !== 'object' || typeof history.earlierHistoryUnknown !== 'boolean') throw invalid()
  const unit = readUnit(history.unit)
  if (id !== undefined && unit.id !== id || !Number.isSafeInteger(history.revision) || history.revision < 0 ||
      typeof history.today !== 'string' || !Array.isArray(history.originalMovements) || !history.originalMovements.every(isMovement) ||
      !Array.isArray(history.corrections) || !history.corrections.every((c) => c && Number.isSafeInteger(c.id) && Number.isSafeInteger(c.movementId) && typeof c.entryActor === 'string' && typeof c.entryTime === 'string' && typeof c.reason === 'string') || !Array.isArray(history.movements) || !history.movements.every(isMovement) ||
      !Array.isArray(history.stays) || !history.stays.every((s) => s && projectId(s.projectId) && s.projectId !== null &&
        typeof s.projectName === 'string' && isMovement(s.arrival) && (s.departure === null || isMovement(s.departure)) &&
        (s.days === null || Number.isInteger(s.days) && s.days >= 0)) ||
      !Array.isArray(history.totals) || !history.totals.every((t) => t && projectId(t.projectId) && t.projectId !== null &&
        typeof t.projectName === 'string' && Number.isInteger(t.knownDays) && t.knownDays >= 0 && typeof t.incomplete === 'boolean')) throw invalid()
  return { ...history, unit }
}
export async function unitHistory(token: string, id: number): Promise<UnitHistory> {
  return readHistory(await requestInventory(token, `/v1/item-units/${encodeURIComponent(id)}/history`), id)
}
export async function projectUnitHistory(token: string, id: number): Promise<UnitHistory[]> {
  const rows = await requestInventory(token, `/v1/projects/${encodeURIComponent(id)}/unit-history`)
  if (!Array.isArray(rows)) throw new Error('Inventory service returned invalid project equipment history.')
  return rows.map((row) => readHistory(row))
}

export async function correctUnitHistory(token: string, id: number, input: UnitCorrectionInput): Promise<UnitHistory> {
  return readHistory(await requestInventory(token, `/v1/item-units/${encodeURIComponent(id)}/corrections`, 'POST', input), id)
}
