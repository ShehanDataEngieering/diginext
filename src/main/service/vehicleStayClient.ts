import type { VehicleHistory, VehicleMovement, VehicleMoveInput, VehicleCorrectionInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'

function isMovement(m: VehicleMovement): boolean {
  return !!m && Number.isSafeInteger(m.id) && m.id > 0 && (m.eventDate === null || typeof m.eventDate === 'string') &&
    Number.isSafeInteger(m.eventOrder) && m.eventOrder > 0 && typeof m.odometerKm === 'string' &&
    !!m.assignedBy && ['name', 'account'].includes(m.assignedBy.kind) && typeof m.assignedBy.name === 'string' &&
    typeof m.entryActor === 'string' && typeof m.entryTime === 'string' && typeof m.reason === 'string'
}
function readHistory(value: unknown, id?: number): VehicleHistory {
  const h = value as VehicleHistory
  if (!h || typeof h !== 'object' || !h.vehicle || !Number.isSafeInteger(h.vehicle.id) || h.vehicle.id < 1 || (id !== undefined && h.vehicle.id !== id) ||
      typeof h.vehicle.registrationNumber !== 'string' || !Number.isSafeInteger(h.revision) || h.revision < 0 || typeof h.today !== 'string' ||
      !(h.currentProjectId === null || Number.isSafeInteger(h.currentProjectId)) || !(h.currentProjectName === null || typeof h.currentProjectName === 'string') ||
      !Array.isArray(h.movements) || !h.movements.every(isMovement) || !Array.isArray(h.originalMovements) || !h.originalMovements.every(isMovement) ||
      !Array.isArray(h.corrections) || !h.corrections.every((c) => c && Number.isSafeInteger(c.id) && Number.isSafeInteger(c.movementId) && typeof c.reason === 'string' && typeof c.entryActor === 'string' && typeof c.entryTime === 'string') ||
      !Array.isArray(h.stays) || !h.stays.every((s) => s && Number.isSafeInteger(s.projectId) && typeof s.projectName === 'string' && isMovement(s.arrival) &&
        (s.departure === null || isMovement(s.departure)) && (s.days === null || Number.isInteger(s.days) && s.days >= 0)) ||
      !Array.isArray(h.totals) || !h.totals.every((t) => t && Number.isSafeInteger(t.projectId) && typeof t.projectName === 'string' && Number.isInteger(t.knownDays) && t.knownDays >= 0 && typeof t.incomplete === 'boolean')) {
    throw new Error('Inventory service returned invalid vehicle history. Refresh and try again.')
  }
  return h
}
export async function vehicleHistory(token: string, id: number): Promise<VehicleHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/history`), id)
}
export async function moveVehicle(token: string, id: number, input: VehicleMoveInput): Promise<VehicleHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/movements`, 'POST', input), id)
}
export async function projectVehicles(token: string, id: number): Promise<VehicleHistory[]> {
  const rows = await requestInventory(token, `/v1/projects/${encodeURIComponent(id)}/vehicles`)
  if (!Array.isArray(rows)) throw new Error('Inventory service returned invalid project vehicles.')
  return rows.map((row) => readHistory(row))
}
export async function correctVehicle(token: string, id: number, input: VehicleCorrectionInput): Promise<VehicleHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/corrections`, 'POST', input), id)
}
