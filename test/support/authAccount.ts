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
