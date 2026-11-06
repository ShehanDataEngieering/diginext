import { readFileSync, unlinkSync } from 'node:fs'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { loadTestEnvironment } from './environment'
import { cleanupAuthIntent } from './ownedIdentity'
import { removeTestPhoto } from './photo'

async function main(): Promise<void> {
  const values = loadTestEnvironment()
  const paths = process.argv.slice(2)
  if (!paths.length) throw new Error('Pass explicit owned-fixture manifest paths; cleanup never scans or sweeps services.')
  for (const path of paths) {
    const fixture = JSON.parse(readFileSync(path, 'utf8')) as { kind: string; id: string; projectRef: string; email?: string }
    if (fixture.projectRef !== values.DIGINEXT_TEST_PROJECT_REF) throw new Error('Fixture belongs to a different target.')
    const headers = { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}` }
    if (fixture.kind === 'schema' && /^diginext_test_[a-f0-9]{32}$/.test(fixture.id)) {
      const db = new PostgresAdapter(values.POSTGRES_CONNECTION_STRING)
      try { await db.exec(`DROP SCHEMA IF EXISTS ${fixture.id} CASCADE`) } finally { await db.close() }
    } else if (fixture.kind === 'auth' && /^[a-f0-9-]{36}$/.test(fixture.id) && /^diginext-test-[a-f0-9-]+@example\.com$/.test(fixture.email ?? '')) {
      const url = `${values.SUPABASE_URL}/auth/v1/admin/users/${fixture.id}`
      const existing = await fetch(url, { headers })
      if (existing.status !== 404) {
        if (!existing.ok || ((await existing.json()) as { email: string }).email !== fixture.email) throw new Error('Auth fixture ownership cannot be verified.')
        if (!(await fetch(url, { method: 'DELETE', headers })).ok) throw new Error('Auth fixture cleanup failed.')
      }
    } else if (fixture.kind === 'auth-intent' && fixture.id === fixture.email && /^diginext-test-[a-f0-9-]{36}@example\.com$/.test(fixture.email ?? '')) {
      await cleanupAuthIntent(fixture.email!)
    } else if (fixture.kind === 'photo' && /^(?:photo-\d+-(?:[a-f0-9]{8}|[a-f0-9]{32})\.(png|jpe?g|gif|webp|bmp)|bill-original-[a-f0-9-]+\.(pdf|png|jpe?g|gif|webp|bmp))$/.test(fixture.id)) {
      await removeTestPhoto(fixture.id)
    } else { throw new Error('Unrecognized owned fixture; refusing cleanup.') }
    unlinkSync(path)
    console.log(`Owned ${fixture.kind} fixture removed.`)
  }
}
main().catch(() => { console.error('Owned fixture cleanup failed; manifest retained. Check configuration and ownership locally.'); process.exitCode = 1 })
