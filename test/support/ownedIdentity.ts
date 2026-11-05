import { randomUUID } from 'node:crypto'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'

/** Recover only an explicitly recorded, generated exact identity after an ambiguous create. */
export async function cleanupAuthIntent(email: string): Promise<void> {
  const values = loadTestEnvironment()
  if (!/^diginext-test-[a-f0-9-]{36}@example\.com$/.test(email)) throw new Error('Unrecognized Auth creation intent.')
  const headers = { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}` }
  for (let page = 1; ; page++) {
    const response = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users?per_page=200&page=${page}`, { headers })
    if (!response.ok) throw new Error('Owned account recovery lookup failed.')
    const { users } = await response.json() as { users: { id: string; email: string }[] }
    for (const user of users.filter((user) => user.email === email)) {
      const deleted = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers })
      if (!deleted.ok) throw new Error('Owned account cleanup failed.')
    }
    if (users.length < 200) return
  }
}

/** Persist intent before effects, then promote a confirmed public result to exact ID/email ownership. */
export async function ownedIdentity() {
  const values = loadTestEnvironment()
  const email = `diginext-test-${randomUUID()}@example.com`
  let ownership = recordFixture({ kind: 'auth-intent', id: email, email, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
  return { email, get manifestPath() { return ownership.path }, forget: () => ownership.forget(),
    recordId: (id: string) => {
      if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid owned account ID.')
      const confirmed = recordFixture({ kind: 'auth', id, email, projectRef: values.DIGINEXT_TEST_PROJECT_REF })
      ownership.forget()
      ownership = confirmed
    },
    cleanup: async () => { await cleanupAuthIntent(email); ownership.forget() }
  }
}
