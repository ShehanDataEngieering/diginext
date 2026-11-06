import { adminEmails } from '../main/auth/verifySession'
import type { AppUser } from '../shared/ipc'
import { RequestError } from './request'

export interface UserManagementConfig { url: string; key: string; fetch?: typeof globalThis.fetch; onMutationStart?: () => void }

/** Local validation or an explicit provider no-write rejection, never a lost response. */
export class AccountActionNotApplied extends RequestError {}

/** Privileged Auth I/O belongs exclusively to the trusted runtime. */
export function createUserManagement(config: UserManagementConfig) {
  async function provider(path: string, method = 'GET', body?: unknown, missingAsNull = false): Promise<unknown> {
    if (['PUT','DELETE'].includes(method)) config.onMutationStart?.()
    const response = await (config.fetch ?? globalThis.fetch)(`${config.url}/auth/v1/admin/users${path}`, {
      method, headers: { apikey: config.key, Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10_000)
    })
    if (missingAsNull && [404, 422].includes(response.status)) return null
    if (!response.ok) {
      // Inspect only the provider's machine code; never forward its body/password/config.
      const failure: unknown = await response.json().catch(() => null)
      const code = failure && typeof failure === 'object' ? String('error_code' in failure ? failure.error_code : 'code' in failure ? failure.code : '') : ''
      if (response.status === 404 && code === 'user_not_found') throw new AccountActionNotApplied('Account provider rejected a missing account.', 503)
      if (response.status === 422 && ['email_exists', 'user_already_exists'].includes(code)) {
        throw new RequestError('An account with this email already exists.', 409)
      }
      if (response.status === 401 && failure && typeof failure === 'object' && 'message' in failure && failure.message === 'Invalid API key') throw new AccountActionNotApplied('Account gateway rejected the credentials before mutation.', 503)
      throw new Error('Account provider request failed.')
    }
    return response.status === 204 ? null : response.json()
  }
  function publicUser(value: unknown): AppUser {
    if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || !value.id ||
        !('email' in value) || typeof value.email !== 'string') throw new Error('Invalid account provider response.')
    for (const key of ['created_at', 'last_sign_in_at', 'banned_until'] as const) {
      if (key in value && value[key] != null && typeof value[key] !== 'string') throw new Error('Invalid account provider timestamp.')
    }
    const user = value as { id: string; email: string; created_at?: string; last_sign_in_at?: string | null; banned_until?: string | null }
    return { id: user.id, email: user.email, createdAt: user.created_at ?? '', lastSignInAt: user.last_sign_in_at ?? null,
      isAdmin: adminEmails().includes(user.email.toLowerCase()), disabled: !!user.banned_until && Date.parse(user.banned_until) > Date.now() }
  }
  async function listUsers(): Promise<AppUser[]> {
    const result: AppUser[] = []
    for (let page = 1; ; page++) {
      const data = await provider(`?per_page=200&page=${page}`)
      const users = Array.isArray(data) ? data : data && typeof data === 'object' && 'users' in data ? data.users : null
      if (!Array.isArray(users)) throw new Error('Invalid account provider directory.')
      result.push(...users.map(publicUser))
      if (users.length < 200) return result.sort((a, b) => a.email.localeCompare(b.email))
    }
  }
  function passwordInput(password: string): void {
    if (typeof password !== 'string' || password.length < 8) throw new AccountActionNotApplied('Password must be at least 8 characters.')
  }
  async function createUser(email: string, password: string): Promise<AppUser> {
    if (typeof email !== 'string' || !email.trim()) throw new RequestError('Email is required.')
    passwordInput(password)
    return publicUser(await provider('', 'POST', { email: email.trim().toLowerCase(), password, email_confirm: true }))
  }
  async function updateUser(id: string, patch: unknown): Promise<AppUser> {
    const user = publicUser(await provider(`/${encodeURIComponent(id)}`, 'PUT', patch))
    if (user.id !== id) throw new Error('Account provider returned a different account.')
    return user
  }
  async function deleteUser(id: string): Promise<null> {
    const existing = await listUsers()
    if (existing.length <= 1) throw new AccountActionNotApplied('Cannot delete the last remaining user — at least one account must stay.', 409)
    await provider(`/${encodeURIComponent(id)}`, 'DELETE')
    return null
  }
  async function getUser(id: string): Promise<AppUser | null> {
    const value = await provider(`/${encodeURIComponent(id)}`, 'GET', undefined, true)
    return value === null ? null : publicUser(value)
  }
  return { listUsers, createUser, deleteUser, getUser,
    setUserPassword: async (id: string, password: string) => { passwordInput(password); return updateUser(id, { password }) },
    setUserDisabled: (id: string, disabled: boolean) => updateUser(id, { ban_duration: disabled ? '876000h' : 'none' }) }
}
