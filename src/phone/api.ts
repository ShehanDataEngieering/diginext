import { createClient } from '@supabase/supabase-js'
declare const __PHONE_AUTH__: { url: string; key: string }
export const auth = createClient(__PHONE_AUTH__.url, __PHONE_AUTH__.key, { auth: { detectSessionInUrl: false } })

export class ServiceFailure extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const reading = method === 'GET' || method === 'HEAD'
  if (!navigator.onLine) throw new ServiceFailure(0, 'Internet required. Nothing is queued offline.')
  const { data, error } = await auth.auth.getSession()
  if (error || !data.session) throw new ServiceFailure(401, 'Session expired. Sign out and sign in again.')
  let response: Response
  try { response = await fetch(`/v1/${path}`, { method,
    headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) }) }
  catch { throw new ServiceFailure(0, reading ? 'Network interrupted. Read failed. Retry online.' : 'Network interrupted. Save outcome is unconfirmed; retry the same save online.') }
  if (!response.ok) {
    const prefix = response.status === 401 ? 'Session expired. Sign out and sign in again.' : response.status === 409 ? 'Conflict. Refresh the unit before trying a new save.' : response.status >= 500 ? (reading ? 'Read unavailable. Retry online.' : 'Service or save unavailable. Retry online.') : 'Request refused.'
    let detail = ''
    if (response.status === 409) {
      try { const body = await response.json(); if (typeof body.error === 'string' && body.error.length <= 500) detail = ` ${body.error}` } catch { /* Keep the status-specific fallback. */ }
    }
    throw new ServiceFailure(response.status, prefix + detail)
  }
  try { return await response.json() as T }
  catch { throw new ServiceFailure(0, reading ? 'Read response is unconfirmed. Retry online.' : 'Save outcome is unconfirmed. Retry the same save online.') }
}
