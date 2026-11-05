import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { loadTestEnvironment } from '../support/environment'
import { createItem } from '../../src/main/db/repositories/items'

loadTestEnvironment()
const directory = mkdtempSync(join(tmpdir(), 'diginext-service-startup-'))
after(() => rmSync(directory, { recursive: true, force: true }))
symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
execFileSync(resolve('node_modules/.bin/vite'), ['build', '--config', 'service.vite.config.ts', '--outDir', join(directory, 'bundle')], {
  stdio: 'pipe', timeout: 90_000
})
const entry = join(directory, 'bundle/index.cjs')

test('built service refuses unselected or unsafe disposable setup before any network operation', () => {
  const rejected = join(directory, 'rejected')
  mkdirSync(rejected)
  const marker = join(rejected, 'network-attempt')
  const probe = join(rejected, 'probe.cjs')
  writeFileSync(probe, `const fs=require('node:fs');const reject=()=>{fs.writeFileSync(${JSON.stringify(marker)},'attempt');process.exit(97)};require('node:net').Socket.prototype.connect=reject;globalThis.fetch=reject;`)
  writeFileSync(join(rejected, '.env'), 'POSTGRES_CONNECTION_STRING=postgresql://synthetic:legacy-bait@127.0.0.1:1/postgres\n')
  const unsafe = join(rejected, 'unsafe-config')
  writeFileSync(unsafe, 'DIGINEXT_TEST_PROJECT_REF=unrecognized-project\nDIGINEXT_TEST_DISPOSABLE=true\n', { mode: 0o600 })
  const certificate = join(rejected, 'synthetic-ca')
  writeFileSync(certificate, '')
  for (const [args, settings] of [
    [[], { NODE_ENV: 'production' }],
    [['--disposable'], {}],
    [['--disposable'], { DIGINEXT_TEST_CONFIG: unsafe }],
    [['--disposable'], { DIGINEXT_TEST_CONFIG: unsafe,
      DATABASE_TYPE: 'postgres', DIGINEXT_TEST_SCHEMA: 'diginext_test_00000000000000000000000000000000',
      POSTGRES_CONNECTION_STRING: `postgresql://synthetic:inherited-bait@127.0.0.1:1/postgres?sslmode=verify-full&sslrootcert=${encodeURIComponent(certificate)}`,
      SUPABASE_URL: 'https://production.invalid', VITE_SUPABASE_ANON_KEY: 'synthetic-public' }]
  ] as const) {
    const result = spawnSync(process.execPath, ['--require', probe, entry, ...args], {
      cwd: rejected, env: { PATH: process.env.PATH, ...settings }, encoding: 'utf8', timeout: 15_000
    })
    assert.equal(result.error, undefined)
    assert.notEqual(result.status, 0, 'unselected or unsafe service startup must fail')
    assert.equal(existsSync(marker), false, 'service target guard must run before any network operation')
    assert.doesNotMatch(`${result.stdout}${result.stderr}`, /legacy-bait|inherited-bait/)
  }
})

test('built service starts on an owned schema and serves authenticated disposable inventory', { timeout: 60_000 }, async () => {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  const child = spawn(process.execPath, [entry, '--disposable'], {
    env: { PATH: process.env.PATH, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!), DIGINEXT_TEST_SCHEMA: database.schema,
      PORT: '0', SUPABASE_AUTH_KEY: 'synthetic-unrelated-public-key' },
    stdio: ['ignore', 'pipe', 'ignore']
  })
  const exit = once(child, 'exit')
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Guarded built service did not start in time.')), 30_000)
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Guarded built service exited before listening.')) })
      child.on('error', reject)
      child.stdout.on('data', (data) => {
        const match = /Inventory service listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(String(data))
        if (match) { clearTimeout(timer); resolve(match[1]) }
      })
    })
    await createItem(database.db, { category: 'Test', name: 'Built service inventory', initialStock: 0 })
    assert.equal((await fetch(`${url}/v1/dashboard`)).status, 401)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    const response = await fetch(`${url}/v1/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(response.status, 200, 'disposable service identity must use the explicitly selected project key')
    const dashboard = await response.json()
    assert.equal(dashboard.rows[0].name, 'Built service inventory')
    assert.equal(dashboard.rows[0].totalUnits, 0)
    child.kill('SIGTERM')
    assert.deepEqual(await exit, [0, null], 'owned service must stop cleanly without terminating other processes')
  } finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGTERM'); await exit }
    try { await account?.cleanup() } finally { await database.cleanup() }
  }
})
