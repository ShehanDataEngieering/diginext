import type { BillContextSelectionInput, BillContextHistory, MaintenanceHistory, MaintenanceInput, MaintenanceEditInput } from '../../shared/ipc'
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

function readBillContext(value: unknown, id: number): BillContextHistory {
  const result = value as BillContextHistory
  if (!result || result.vehicleId !== id || !Number.isSafeInteger(result.movementRevision) ||
      !Array.isArray(result.bills) || !result.bills.every(b => b && b.bill?.vehicleId === id && Number.isSafeInteger(b.bill.id) && Number.isSafeInteger(b.revision) &&
        ['MATCHED', 'AMBIGUOUS', 'UNKNOWN', 'UNMATCHED', 'UNRESOLVED'].includes(b.status) && Array.isArray(b.candidates) && Array.isArray(b.events)) ||
      !Array.isArray(result.stays) || !result.stays.every(s => s && Number.isSafeInteger(s.arrival?.id) && Array.isArray(s.bills) && /^\d+\.\d{2}$/.test(s.total)) ||
      !Array.isArray(result.projectTotals) || !result.projectTotals.every(p => p && Number.isSafeInteger(p.projectId) && /^\d+\.\d{2}$/.test(p.total))) throw new Error('Inventory service returned invalid bill context. Refresh and try again.')
  return result
}
export async function billContextHistory(token: string, id: number): Promise<BillContextHistory> {
  return readBillContext(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/bill-context`), id)
}

export async function selectBillContext(token: string, id: number, billId: number, input: BillContextSelectionInput): Promise<BillContextHistory> {
  return readBillContext(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/bill-context/${encodeURIComponent(billId)}/selections`, 'POST', input), id)
}
