import type { MaintenanceHistory, MaintenanceInput, MaintenanceEditInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'

function readHistory(value: unknown, id: number): MaintenanceHistory {
  const h = value as MaintenanceHistory
  if (!h || h.vehicleId !== id || !Array.isArray(h.bills) || !h.bills.every(b => b && Number.isSafeInteger(b.id) && b.vehicleId === id && typeof b.requestId === 'string' && b.currency === 'SEK' &&
      typeof b.maintenanceDate === 'string' && typeof b.description === 'string' && typeof b.invoiceTotal === 'string' && /^\d+\.\d{2}$/.test(b.invoiceTotal) &&
      b.original && typeof b.original.description === 'string' && typeof b.original.invoiceTotal === 'string' && Number.isSafeInteger(b.revision) && Array.isArray(b.edits) && b.edits.every(e => e && typeof e.reason === 'string' && typeof e.entryActor === 'string' && typeof e.entryTime === 'string') && typeof b.entryActor === 'string' && typeof b.entryTime === 'string') || typeof h.lifetimeTotal !== 'string' || !/^\d+\.\d{2}$/.test(h.lifetimeTotal) ||
      !Array.isArray(h.years) || !h.years.every(y => y && /^\d{4}$/.test(y.year) && /^\d+\.\d{2}$/.test(y.total))) throw new Error('Inventory service returned invalid maintenance history. Refresh and try again.')
  return h
}
export async function maintenanceHistory(token: string, id: number): Promise<MaintenanceHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/maintenance`), id)
}
export async function createMaintenance(token: string, id: number, input: MaintenanceInput): Promise<MaintenanceHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/maintenance`, 'POST', input), id)
}

export async function editMaintenance(token: string, id: number, billId: number, input: MaintenanceEditInput): Promise<MaintenanceHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/maintenance/${encodeURIComponent(billId)}/edits`, 'POST', input), id)
}
