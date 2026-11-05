import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { loadTestEnvironment } from '../support/environment'

async function fixture(accountsFetch?: typeof globalThis.fetch) {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const secrets: string[] = Object.values(loadTestEnvironment()).filter((v) => v.length > 15)
  const cleanup = async () => { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
  try {
    account = await createTestAccount(); secrets.push(account.password)
    const session = await signInTestAccount(account.email, account.password); secrets.push(session.token)
    service = await startTestService(database.db, { accountsFetch })
    const request = (path = '/v1/users', method = 'GET', body?: unknown, token = session.token) => fetch(`${service!.url}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-actor-email': account!.email, 'x-role': 'admin' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const redact = (error: unknown) => {
      let message = error instanceof Error ? error.message : String(error)
      for (const secret of secrets) message = message.replaceAll(secret, '[redacted]')
      const sanitized = new Error(message)
      if (error instanceof Error && error.name === 'AssertionError') Object.assign(sanitized, { name: 'AssertionError', code: 'ERR_ASSERTION' })
      return sanitized
    }
    return { account, service, session, request, cleanup, redact, protectSecret: (secret: string) => secrets.push(secret) }
  } catch (error) { await cleanup(); throw new Error('Account HTTP fixture setup failed.') }
}
const id = '00000000-0000-0000-0000-000000000000'
const actions = [
  ['/v1/users', 'GET', undefined], ['/v1/users', 'POST', {}], [`/v1/users/${id}`, 'DELETE', undefined],
  [`/v1/users/${id}/password`, 'PATCH', {}], [`/v1/users/${id}/disabled`, 'PATCH', {}]
] as const

test('account HTTP rejects unsigned invalid forged expired and disabled sessions before bodies and provider effects', { timeout: 90_000 }, async () => {
  let effects = 0
  const run = await fixture(async () => { effects++; return new Response('{}', { status: 503 }) })
  const originalNow = Date.now
  try {
    const forged = `${run.session.token.split('.').slice(0, 2).join('.')}.forged`
    for (const token of ['', 'invalid', forged]) for (const [path, method, body] of actions) {
      const response = await run.request(path, method, body, token)
      assert.equal(response.status, 401, 'account HTTP must reject unverified callers')
      assert.deepEqual(Object.keys(await response.json()), ['error'])
      assert.equal(response.headers.get('cache-control'), 'no-store')
    }
    // A malformed unsigned body must still be rejected by identity before JSON parsing.
    const malformed = await fetch(`${run.service.url}/v1/users`, { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } })
    assert.equal(malformed.status, 401, 'account authentication must precede body parsing')
    Date.now = () => (run.session.expiresAt + 1) * 1000
    for (const [path, method, body] of actions) assert.equal((await run.request(path, method, body)).status, 401, 'account HTTP must reject expired sessions')
    Date.now = originalNow
    const values = loadTestEnvironment()
    assert.equal((await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${run.account.id}`, { method: 'PUT',
      headers: { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ban_duration: '876000h' }) })).ok, true, 'owned disabled-session precondition')
    for (const [path, method, body] of actions) assert.equal((await run.request(path, method, body)).status, 401, 'account HTTP must reject disabled sessions')
    assert.equal(effects, 0, 'unauthenticated account actions must have no provider effects')
  } catch (error) { throw run.redact(error) } finally { Date.now = originalNow; await run.cleanup() }
})

test('account HTTP preserves last-account protection and paginated public directory at external provider seam', { timeout: 60_000 }, async () => {
  let mode = 'single'
  let deletes = 0
  const providerUser = { id, email: 'isolated@example.com', created_at: '2026-01-01T00:00:00Z', last_sign_in_at: null,
    banned_until: null, password: 'synthetic-private', app_metadata: { secret: 'synthetic-private' } }
  const run = await fixture(async (input, init) => {
    if (init?.method === 'DELETE') { deletes++; return Response.json({}) }
    const page = new URL(String(input)).searchParams.get('page')
    return Response.json({ users: mode === 'single' ? [providerUser] : page === '1' ? Array.from({ length: 200 }, (_, n) => ({ ...providerUser, id: `synthetic-${n}` })) : [providerUser] })
  })
  try {
    const listed = await run.request()
    assert.equal(listed.status, 200, 'ordinary staff must list accounts')
    const users = await listed.json()
    assert.deepEqual(Object.keys(users[0]).sort(), ['createdAt', 'disabled', 'email', 'id', 'isAdmin', 'lastSignInAt'], 'account DTO must expose only public fields')
    assert.equal(JSON.stringify(users).includes('synthetic-private'), false, 'account DTO must omit provider-private fields')
    const refused = await run.request(`/v1/users/${id}`, 'DELETE')
    assert.equal(refused.status, 409, 'last-account deletion must be refused by the real application operation')
    assert.equal(deletes, 0, 'last-account refusal must precede provider deletion')
    assert.match((await refused.json()).error, /last remaining user/)
    mode = 'pages'
    assert.equal((await (await run.request()).json()).length, 201, 'account directory must include every provider page')
  } catch (error) { throw run.redact(error) } finally { await run.cleanup() }
})

test('account HTTP provider failures remain unsuccessful safe responses for every action', { timeout: 60_000 }, async () => {
  let failing = 'GET'
  const run = await fixture(async (_input, init) => {
    if (init?.method === failing) return Response.json({ message: 'private-provider-body', echo: init.body }, { status: 500 })
    return Response.json({ users: [{ id, email: 'a@example.com' }, { id: 'other', email: 'b@example.com' }] })
  })
  try {
    for (const [path, method, body] of [
      ['/v1/users', 'GET', undefined], ['/v1/users', 'POST', { email: 'failure@example.com', password: 'synthetic-password' }],
      [`/v1/users/${id}`, 'DELETE', undefined], [`/v1/users/${id}/password`, 'PATCH', { password: 'synthetic-password' }],
      [`/v1/users/${id}/disabled`, 'PATCH', { disabled: true }]
    ] as const) {
      failing = method === 'PATCH' ? 'PUT' : method
      const response = await run.request(path, method, body)
      assert.equal(response.status, 503, 'account provider failure must never report success')
      assert.deepEqual(await response.json(), { error: 'Inventory service is unavailable. Try again shortly.' }, 'account provider failure must expose only the static safe error')
    }
    for (const [path, method, body] of actions.filter((a) => a[1] === 'POST' || a[1] === 'PATCH')) {
      assert.equal((await run.request(path, method, body)).status, 400, 'account operations must reject missing typed input')
    }
    assert.equal((await run.request(`/v1/users/${id}/disabled`, 'PATCH', { disabled: 'false' })).status, 400)
    assert.equal((await run.request('/v1/users', 'POST', { email: 'a@example.com', password: 'short' })).status, 400, 'account passwords must preserve minimum length')
  } catch (error) { throw run.redact(error) } finally { await run.cleanup() }
})

test('account HTTP rejects malformed successful provider records without leaking private fields', { timeout: 60_000 }, async () => {
  const run = await fixture(async () => Response.json({ users: [{ id, email: 'isolated@example.com', created_at: { diagnostic: 'private-provider-body' } }] }))
  try {
    const response = await run.request()
    assert.equal(response.status, 503, 'malformed provider account fields must fail closed')
    assert.deepEqual(await response.json(), { error: 'Inventory service is unavailable. Try again shortly.' })
  } catch (error) { throw run.redact(error) } finally { await run.cleanup() }
})

test('account HTTP preserves safe duplicate conflicts for both provider error formats', { timeout: 60_000 }, async () => {
  let legacy = true
  const run = await fixture(async () => Response.json(legacy ? { code: 422, error_code: 'email_exists', msg: 'private-provider-body' } :
    { code: 'user_already_exists', message: 'private-provider-body' }, { status: 422 }))
  try {
    for (const format of [true, false]) {
      legacy = format
      const response = await run.request('/v1/users', 'POST', { email: 'duplicate@example.com', password: 'synthetic-password' })
      assert.equal(response.status, 409, 'duplicate account creation must preserve safe conflict feedback')
      assert.deepEqual(await response.json(), { error: 'An account with this email already exists.' })
    }
  } catch (error) { throw run.redact(error) } finally { await run.cleanup() }
})

test('account creation intents and confirmed IDs recover by explicit manifest without touching another owned account', { timeout: 90_000 }, async () => {
  const { execFileSync } = await import('node:child_process')
  const { randomUUID } = await import('node:crypto')
  const { ownedIdentity } = await import('../support/ownedIdentity')
  const run = await fixture()
  try {
    for (const promote of [false, true]) {
      const owned = await ownedIdentity()
      let recovered = false
      const password = `Test-${randomUUID()}-aA1!`
      run.protectSecret(password)
      try {
        const response = await run.request('/v1/users', 'POST', { email: owned.email, password })
        assert.equal(response.status, 201)
        const saved = await response.json()
        if (promote) owned.recordId(saved.id)
        execFileSync(process.execPath, ['--import', require.resolve('tsx'), 'test/support/cleanupFixture.ts', owned.manifestPath], { stdio: 'pipe', timeout: 30_000 })
        recovered = true
        const listed = await (await run.request()).json() as { id: string }[]
        assert.equal(listed.some((u) => u.id === saved.id), false, 'explicit owned account recovery must remove the intended identity')
        assert.equal(listed.some((u) => u.id === run.account.id), true, 'explicit account recovery must preserve the other owned staff identity')
      } finally { if (!recovered) await owned.cleanup() }
    }
  } catch (error) { throw run.redact(error) } finally { await run.cleanup() }
})
