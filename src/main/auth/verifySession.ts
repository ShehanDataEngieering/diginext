import type { ProviderPrincipal } from '../../shared/ipc'
function envEmails(name: string): string[] {
  return (process.env[name] ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
}

// Legacy admin labels come from configuration. Account-management permission
// deliberately belongs to every verified staff session, not this label list.
export function adminEmails(): string[] {
  const admins = envEmails('ADMIN_EMAILS')
  return admins.length > 0 ? admins : envEmails('ALLOWED_EMAILS')
}

export interface SupabaseSessionConfig { url: string; key: string }

function getSupabaseConfig(): SupabaseSessionConfig {
  const url = process.env.SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new Error('SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set in the selected environment for session verification.')
  }
  return { url, key }
}

/**
 * Bind identity to the configured provider and its independently verified user.
 * Only the trusted provider response supplies the immutable subject and email.
 * Returns null for a missing, expired, or invalid token.
 */
export interface VerifiedPrincipal extends ProviderPrincipal { email: string }

export async function getVerifiedPrincipal(token: string, config?: SupabaseSessionConfig): Promise<VerifiedPrincipal | null> {
  if (typeof token !== 'string' || !token) return null
  // These unverified claims can only reject; Supabase still verifies every accepted token.
  let expiresAt: number
  let subject: string
  let issuer: string
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { exp?: number; sub?: string; iss?: string }
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return null
    if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.iss !== 'string') return null
    subject = claims.sub; issuer = claims.iss
    expiresAt = claims.exp * 1000
    if (expiresAt <= Date.now()) return null
  } catch { return null }
  const { url, key } = config ?? getSupabaseConfig()
  if (issuer !== `${url}/auth/v1`) return null
  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: key }
    })
    if (!response.ok) return null
    const user = (await response.json()) as { id?: string; email?: string; banned_until?: string; is_anonymous?: boolean }
    if (expiresAt <= Date.now()) return null
    if (user.id !== subject || !user.email || user.is_anonymous || user.banned_until && Date.parse(user.banned_until) > Date.now()) return null
    return { issuer, subject: user.id, email: user.email.toLowerCase() }
  } catch {
    return null
  }
}

export async function getVerifiedEmail(token: string, config?: SupabaseSessionConfig): Promise<string | null> {
  return (await getVerifiedPrincipal(token, config))?.email ?? null
}

/**
 * Anyone with a valid Supabase session may use the app — the set of users is
 * controlled by admins through the User Management screen (and self-signups
 * must be disabled in the Supabase project). Returns false only for a
 * missing/invalid token.
 */
export async function verifySession(token: string, config?: SupabaseSessionConfig): Promise<boolean> {
  return (await getVerifiedEmail(token, config)) !== null
}

/** True only if the token belongs to a user whose email is in ADMIN_EMAILS. */
export async function isAdmin(token: string): Promise<boolean> {
  const email = await getVerifiedEmail(token)
  if (!email) return false
  return adminEmails().includes(email)
}
