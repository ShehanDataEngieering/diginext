import type { DeadlineHistory, DeadlineInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'
function readHistory(value: unknown, id: number): DeadlineHistory {
  const h = value as DeadlineHistory
  if (!h || h.vehicleId !== id || typeof h.canMaintain !== 'boolean' || typeof h.today !== 'string' ||
      !h.insurance || !h.inspection || ![h.insurance, h.inspection].every(s => Array.isArray(s.records) && s.records.every(r => r && Number.isSafeInteger(r.revision) && r.revision > 0 && r.facts && typeof r.facts.deadline === 'string' && typeof r.entryActor === 'string' && typeof r.entryTime === 'string'))) throw new Error('Inventory service returned invalid deadline history. Refresh and try again.')
  return h
}
export async function deadlineHistory(token: string, id: number): Promise<DeadlineHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/deadlines`), id)
}
export async function saveDeadline(token: string, id: number, input: DeadlineInput): Promise<DeadlineHistory> {
  return readHistory(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(id)}/deadlines`, 'POST', input), id)
}

export async function reminderAuthority(token: string): Promise<import('../../shared/ipc').ReminderAuthorityState> {
  return readAuthority(await requestInventory(token, '/v1/reminder-authority'))
}
function readAuthority(value: unknown): import('../../shared/ipc').ReminderAuthorityState {
  const state = value as import('../../shared/ipc').ReminderAuthorityState
  if (!state || typeof state.configured !== 'boolean' || typeof state.canAppoint !== 'boolean' || typeof state.canMaintain !== 'boolean' || !Number.isSafeInteger(state.revision) || !Array.isArray(state.maintainers) || !state.maintainers.every(id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id))) throw new Error('Inventory service returned invalid reminder authority. Refresh and try again.')
  return state
}
export async function designateReminderMaintainer(token: string, input: import('../../shared/ipc').ReminderDesignationInput): Promise<import('../../shared/ipc').ReminderAuthorityState> {
  return readAuthority(await requestInventory(token, '/v1/reminder-authority', 'POST', input))
}
