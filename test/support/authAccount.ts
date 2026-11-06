import { randomUUID } from 'node:crypto'
import { createUserManagement } from '../../src/service/userManagement'
import { ownedIdentity } from './ownedIdentity'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'

/** Confirmed, synthetic accounts never trigger a real recipient email. */
export async function createTestAccount() {
  const values = loadTestEnvironment()
  const intent = await ownedIdentity()
  const email = intent.email
  const password = `Test-${randomUUID()}-aA1!`
  let user: { id: string }
  try { user = await createUserManagement({ url: values.SUPABASE_URL, key: values.SUPABASE_SERVICE_ROLE_KEY }).createUser(email, password) }
  catch { await intent.cleanup(); throw new Error('Owned Auth fixture creation failed.') }
  const ownership = recordFixture({ kind: 'auth', id: user.id, email, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
  intent.forget()
  let owned = true
  return { email, password, id: user.id, manifestPath: ownership.path, cleanup: async (): Promise<void> => {
    if (!owned) return
    const response = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
      method: 'DELETE', headers: { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}` }
    })
    if (!response.ok) {
      // An application lifecycle journey may already have deleted this exact
      // owned principal. Confirm absence before forgetting its recovery record.
      const absent = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, { headers: { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}` } })
      if (![404,422].includes(absent.status)) throw new Error('Owned test Auth account cleanup failed.')
    }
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
