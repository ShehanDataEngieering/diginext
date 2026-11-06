import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { loadTestEnvironment } from '../support/environment'

test('trusted kit authority binds only the real disposable provider principal', { timeout: 90000 }, async () => {
  const database = await createTestDatabase()
  const accounts: Awaited<ReturnType<typeof createTestAccount>>[] = []
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await upgradePostgresDatabase(database.db)
    const owner = await createTestAccount(); accounts.push(owner)
    const staff = await createTestAccount(); accounts.push(staff)
    const ownerSession = await signInTestAccount(owner.email, owner.password)
    const staffSession = await signInTestAccount(staff.email, staff.password)
    const values = loadTestEnvironment()
    service = await startTestService(database.db, { kitAuthority: { issuer: `${values.SUPABASE_URL}/auth/v1`, subject: owner.id } })
    const call = (token: string, path: string, method = 'GET', body?: unknown) => fetch(`${service!.url}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const own = await call(ownerSession.token, '/v1/kit-reviewers')
    assert.equal(own.status, 200, 'configured verified owner must have the reviewer setup capability')
    assert.equal((await own.json()).canAppoint, true)
    assert.equal((await call(staffSession.token, '/v1/kit-reviewers')).status, 200)
    assert.equal((await (await call(staffSession.token, '/v1/kit-reviewers')).json()).canAppoint, false, 'ordinary matching-issuer subject receives no appointment authority')
    const metadata = await fetch(`${values.SUPABASE_URL}/auth/v1/user`, { method: 'PUT', headers: { Authorization: `Bearer ${staffSession.token}`, apikey: values.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { display_name: 'Avishka', reviewer: true, isAdmin: true } }) })
    assert.equal(metadata.status, 200, 'the owned real staff account can update its user-editable metadata')
    assert.equal((await (await call(staffSession.token, '/v1/kit-reviewers')).json()).canReview, false, 'real editable provider metadata grants no reviewer authority')
    const pieces = staffSession.token.split('.')
    const fake = { ...JSON.parse(Buffer.from(pieces[1], 'base64url').toString()), sub: owner.id }
    const forged = `${pieces[0]}.${Buffer.from(JSON.stringify(fake)).toString('base64url')}.${pieces[2]}`
    assert.equal((await call(forged, '/v1/kit-reviewers')).status, 401, 'forged owner subject cannot bypass fresh provider verification')
    assert.equal((await call(staffSession.token, '/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: staff.id, designated: true, reason: 'Forged self appointment' })).status, 403, 'ordinary staff cannot appoint itself')
  } finally { try { await service?.cleanup() } finally { for (const a of accounts) await a.cleanup(); await database.cleanup() } }
})
