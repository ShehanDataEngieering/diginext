import type { DashboardRollup } from '../../shared/ipc'

const UNAVAILABLE = 'Inventory service is unavailable. Check your connection and try again.'

function dashboardUrl(): string {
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
  return new URL('/v1/dashboard', url).href
}

function isDashboard(value: unknown): value is DashboardRollup {
  if (!value || typeof value !== 'object') return false
  const { projects, rows } = value as Record<string, unknown>
  const number = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
  return Array.isArray(projects) && projects.every((project) => project && number(project.id) && typeof project.name === 'string') &&
    Array.isArray(rows) && rows.every((row) => row && number(row.itemId) && typeof row.category === 'string' && typeof row.name === 'string' &&
      number(row.initialStock) && number(row.available) && number(row.totalUnits) && number(row.retired) &&
      row.countsByProjectId && typeof row.countsByProjectId === 'object' && !Array.isArray(row.countsByProjectId) &&
      Object.values(row.countsByProjectId).every(number))
}

/** Only the staff access token crosses HTTP; privileged desktop configuration stays here. */
export async function fetchDashboard(accessToken: string): Promise<DashboardRollup> {
  const url = dashboardUrl()
  let response: Response
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch { throw new Error(UNAVAILABLE) }
  if (response.status === 401 || response.status === 403) {
    throw new Error('Your session was rejected by the inventory service. Sign out and sign in again.')
  }
  if (!response.ok) throw new Error(UNAVAILABLE)
  let dashboard: unknown
  try { dashboard = await response.json() } catch { throw new Error(UNAVAILABLE) }
  if (!isDashboard(dashboard)) throw new Error('Inventory service returned an invalid dashboard. Try again or contact support.')
  return dashboard
}
