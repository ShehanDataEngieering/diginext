import { randomUUID } from 'node:crypto'
import { createUser } from '../../src/main/auth/userManagement'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'

/** Confirmed, synthetic accounts never trigger a real recipient email. */
export async function createTestAccount() {
  const values = loadTestEnvironment()
  const email = `diginext-test-${randomUUID()}@example.com`
  const password = `Test-${randomUUID()}-aA1!`
  const user = await createUser(email, password)
  const ownership = recordFixture({ kind: 'auth', id: user.id, email, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
  let owned = true
  return { email, password, id: user.id, manifestPath: ownership.path, cleanup: async (): Promise<void> => {
    if (!owned) return
    const response = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
      method: 'DELETE', headers: { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}` }
    })
    if (!response.ok) throw new Error('Owned test Auth account cleanup failed.')
    owned = false
    ownership.forget()
  } }
}

/** Obtain a real public-provider session for native IPC boundary/failure checks. */
export async function signInTestAccount(email: string, password: string) {
  const { createClient } = await import('@supabase/supabase-js')
  const values = loadTestEnvironment()
  const client = createClient(values.SUPABASE_URL, values.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.session?.expires_at) throw new Error('Disposable provider sign-in failed.')
  const claims = JSON.parse(Buffer.from(data.session.access_token.split('.')[1], 'base64url').toString('utf8')) as { exp: number }
  return { token: data.session.access_token, expiresAt: claims.exp, userId: data.session.user.id }
}
