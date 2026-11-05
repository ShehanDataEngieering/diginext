import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { createTestAccount } from '../support/authAccount'
import { createTestDatabase } from '../support/database'
import { loadTestEnvironment } from '../support/environment'

test('explicit manifest recovery removes only the owned disposable schema and Auth fixture', async () => {
  const values = loadTestEnvironment()
  const database = await createTestDatabase()
  const account = await createTestAccount()
  const untouched = await createTestDatabase()
  // Simulate an exited owner: leave its manifests and resources for the public recovery CLI.
  await database.db.close()
  const probe = new PostgresAdapter(database.connectionString, { schema: database.schema, maxConnections: 1 })
  try {
    execFileSync(process.execPath, ['--import', require.resolve('tsx'), resolve('test/support/cleanupFixture.ts'), database.manifestPath, account.manifestPath], { env: process.env, stdio: 'pipe', timeout: 30_000 })
    assert.equal(existsSync(database.manifestPath), false)
    assert.equal(existsSync(account.manifestPath), false)
    assert.equal((await probe.queryOne('SELECT current_schema() AS schema'))?.schema, null)
    assert.equal((await untouched.db.queryOne('SELECT current_schema() AS schema'))?.schema, untouched.schema)
    const signIn = await fetch(`${values.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: values.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: account.email, password: account.password })
    })
    assert.equal(signIn.ok, false, 'removed test account cannot sign in')
  } finally {
    await probe.close()
    await untouched.cleanup()
    // Explicit recovery remains retryable if an assertion or provider request failed.
    for (const path of [database.manifestPath, account.manifestPath]) {
      if (existsSync(path)) execFileSync(process.execPath, ['--import', require.resolve('tsx'), resolve('test/support/cleanupFixture.ts'), path], { env: process.env, stdio: 'pipe', timeout: 30_000 })
    }
  }
})
