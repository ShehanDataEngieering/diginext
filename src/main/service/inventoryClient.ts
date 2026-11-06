import type { DashboardRollup, Item, ItemInput, ItemUnitDeleteResult, ItemUnitFilter, ItemUnitInput, ItemUnitSaveResult, ItemUnitWithDetails, MoveUnitsInput, MoveUnitsResult, Project, ProjectInput, ProjectStatus, UnitMovementBatchInput, Transfer } from '../../shared/ipc'
import { isDashboard, readItem, readProject, readUnit, readPhotoRemovals, readTransfer } from './inventoryResults'

const UNAVAILABLE = 'Inventory service is unavailable. Check your connection and try again.'

function serviceUrl(path: string): string {
  let url: URL
  try { url = new URL(process.env.DIGINEXT_SERVICE_URL ?? '') } catch {
    throw new Error('Inventory service is not configured. Contact support.')
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && process.env.DIGINEXT_ENV !== 'production')) ||
      (process.env.DIGINEXT_ENV === 'test' && !loopback)) {
    throw new Error('Inventory service address is invalid. Contact support.')
  }
  return new URL(path, url).href
}

/** Only the staff access token crosses HTTP; privileged desktop configuration stays here. */
export async function requestInventory(accessToken: string, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const url = serviceUrl(path)
  let response: Response
  try {
    response = await fetch(url, { method, headers: { Authorization: `Bearer ${accessToken}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch { throw new Error(UNAVAILABLE) }
  if (response.status === 401 || response.status === 403) {
    throw new Error('Your session was rejected by the inventory service. Sign out and sign in again.')
  }
  if (!response.ok && [400, 404, 409, 413, 415, 422].includes(response.status)) {
    const failure: unknown = await response.json().catch(() => null)
    if (failure && typeof failure === 'object' && 'error' in failure && typeof failure.error === 'string' && failure.error.length <= 500) {
      throw new Error(failure.error)
    }
  }
  if (!response.ok) throw new Error(UNAVAILABLE)
  try { return await response.json() } catch { throw new Error(UNAVAILABLE) }
}

export async function fetchDashboard(accessToken: string): Promise<DashboardRollup> {
  const dashboard = await requestInventory(accessToken, '/v1/dashboard')
  if (!isDashboard(dashboard)) throw new Error('Inventory service returned an invalid dashboard. Try again or contact support.')
  return dashboard
}

export async function createItem(accessToken: string, input: ItemInput): Promise<Item> {
  return readItem(await requestInventory(accessToken, '/v1/items', 'POST', input))
}

export async function listItems(accessToken: string): Promise<Item[]> {
  const items = await requestInventory(accessToken, '/v1/items')
  if (!Array.isArray(items)) throw new Error('Inventory service returned an invalid catalogue. Try again or contact support.')
  return items.map(readItem)
}

export async function updateItem(accessToken: string, id: number, input: ItemInput): Promise<Item> {
  return readItem(await requestInventory(accessToken, `/v1/items/${encodeURIComponent(String(id))}`, 'PUT', input))
}

export async function deleteItem(accessToken: string, id: number): Promise<void> {
  const result = await requestInventory(accessToken, `/v1/items/${encodeURIComponent(String(id))}`, 'DELETE')
  if (result !== null) throw new Error('Inventory service did not confirm item deletion. Refresh and try again.')
}

export async function listProjects(accessToken: string): Promise<Project[]> {
  const projects = await requestInventory(accessToken, '/v1/projects')
  if (!Array.isArray(projects)) throw new Error('Inventory service returned an invalid project list.')
  return projects.map(readProject)
}

export async function createProject(accessToken: string, input: ProjectInput): Promise<Project> {
  return readProject(await requestInventory(accessToken, '/v1/projects', 'POST', input))
}

export async function updateProject(accessToken: string, id: number, input: ProjectInput): Promise<Project> {
  return readProject(await requestInventory(accessToken, `/v1/projects/${encodeURIComponent(String(id))}`, 'PUT', input))
}

export async function setProjectStatus(accessToken: string, id: number, status: ProjectStatus, movement?: UnitMovementBatchInput): Promise<Project> {
  return readProject(await requestInventory(accessToken, `/v1/projects/${encodeURIComponent(String(id))}/status`, 'PATCH', { status, movement }))
}

export async function listItemUnits(accessToken: string, filter: ItemUnitFilter = {}): Promise<ItemUnitWithDetails[]> {
  const query = new URLSearchParams()
  for (const key of ['itemId', 'projectId', 'status', 'serialId', 'serialSearch'] as const) {
    if (filter[key] !== undefined) query.set(key, String(filter[key]))
  }
  const units = await requestInventory(accessToken, `/v1/item-units${query.size ? `?${query}` : ''}`)
  if (!Array.isArray(units)) throw new Error('Inventory service returned an invalid unit list.')
  return units.map(readUnit)
}

export async function createItemUnit(accessToken: string, input: ItemUnitInput): Promise<ItemUnitWithDetails> {
  return readUnit(await requestInventory(accessToken, '/v1/item-units', 'POST', input))
}

export async function updateItemUnit(accessToken: string, id: number, input: ItemUnitInput): Promise<ItemUnitSaveResult> {
  const result = await requestInventory(accessToken, `/v1/item-units/${encodeURIComponent(String(id))}`, 'PUT', input)
  const removals = readPhotoRemovals(result)
  if (!result || typeof result !== 'object' || !('unit' in result)) throw new Error('Inventory service did not return the saved unit.')
  return { unit: readUnit(result.unit), ...removals }
}

export async function deleteItemUnit(accessToken: string, id: number): Promise<ItemUnitDeleteResult> {
  return readPhotoRemovals(await requestInventory(accessToken, `/v1/item-units/${encodeURIComponent(String(id))}`, 'DELETE'))
}

export async function moveItemUnits(accessToken: string, input: MoveUnitsInput): Promise<MoveUnitsResult> {
  const result = await requestInventory(accessToken, '/v1/item-units/move', 'POST', input)
  if (!result || typeof result !== 'object' || !('movedCount' in result) || typeof result.movedCount !== 'number' ||
      !Number.isInteger(result.movedCount) || result.movedCount < 0 || !('skippedRetired' in result) ||
      typeof result.skippedRetired !== 'number' || !Number.isInteger(result.skippedRetired) || result.skippedRetired < 0) {
    throw new Error('Inventory service did not confirm the assignment. Refresh and try again.')
  }
  return { movedCount: result.movedCount, skippedRetired: result.skippedRetired }
}

export async function listTransfers(accessToken: string, projectId?: number): Promise<Transfer[]> {
  const transfers = await requestInventory(accessToken, `/v1/transfers${projectId === undefined ? '' : `?projectId=${encodeURIComponent(String(projectId))}`}`)
  if (!Array.isArray(transfers)) throw new Error('Inventory service returned invalid movement history.')
  return transfers.map(readTransfer)
}
