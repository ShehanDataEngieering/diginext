import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { accountGateway } from '../support/accountGateway'
import { valuableFixture } from '../support/valuable'
import { signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { ownedIdentity } from '../support/ownedIdentity'
import type { AppUser, KitCapabilities } from '../../src/shared/ipc'

test('uncertain account reset keeps reviewer designation blocked through the same real late Auth effect', { timeout: 120000 }, async (t) => {
  const gateway = await accountGateway()
  let r: Awaited<ReturnType<typeof valuableFixture>> | undefined
  try {
    r = await valuableFixture({ accountsFetch: gateway.fetch })
    gateway.holdNextReset(r.reviewer.id)
    const password = `Test-${randomUUID()}-aA1!`
    const reset = await r.request(`/v1/users/${r.reviewer.id}/password`, 'PATCH', { password }, 1)
    assert.equal(reset.status, 503, 'a real destroyed gateway response must fail the application request')
    assert.equal(gateway.captured(), true, 'the exact real Auth PUT must be held unforwarded')
    const designation = await r.request('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Appointment after uncertain account outcome' })
    const late = await gateway.flush()
    assert.equal(late, 200, 'the same captured request must really reach Auth and complete')
    const changed = await signInTestAccount(r.reviewer.email, password)
    assert.equal(changed.userId, r.reviewer.id, 'new credentials must prove the real late password effect')
    assert.equal(gateway.writes(), 1, 'the gateway must not replay or duplicate the actual provider mutation')
    assert.equal(gateway.forwardedWrites(), 1, 'exactly one real provider mutation must occur outside all account reservation transactions')
    const capability = await fetch(`${r.service.url}/v1/kit-reviewers`, { headers: { Authorization: `Bearer ${changed.token}` } })
    const current = capability.status === 200 ? await capability.json() as KitCapabilities : null
    t.diagnostic(`qualified real order: application=${reset.status}, designation=${designation.status}, late Auth=${late}, new-credential sign-in=true, capability=${capability.status}, review=${current?.canReview ?? false}`)
    assert.equal(designation.status, 409, 'uncertain account reset must retain the reservation against a new reviewer designation')
    assert.ok([403, 409].includes(capability.status) || current?.canReview === false, 'late ordinary password control must not become reviewer power')
  } finally { try { await gateway.flush() } finally { try { await r?.cleanup() } finally { await gateway.cleanup() } } }
})

test('persisted kit authority stays protected when trusted runtime configuration is missing', { timeout: 120000 }, async (t) => {
  const r = await valuableFixture()
  let missing: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Persist protected kit capability' })
    missing = await startTestService(r.database.db)
    const request = (id: string, suffix: string, method: string, body: unknown, who = 1) => fetch(`${missing!.url}/v1/users/${id}${suffix}`, { method,
      headers: { Authorization: `Bearer ${r.sessions[who].token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const password = `Test-${randomUUID()}-aA1!`
    const changed = await request(r.owner.id, '/password', 'PATCH', { password })
    if (changed.status === 200) assert.equal((await signInTestAccount(r.owner.email, password)).userId, r.owner.id, 'an allowed config-loss reset must be qualified by real new credentials')
    t.diagnostic(`persisted owner without runtime binding: ordinary reset=${changed.status}; allowed reset effect qualified before the intended assertion`)
    assert.equal(changed.status, 403, 'persisted kit owner must not become ordinarily resettable when service configuration is missing')
    for (const target of [r.owner, r.reviewer]) for (const [suffix, method, body] of [['/password', 'PATCH', { password }], ['/disabled', 'PATCH', { disabled: true }], ['', 'DELETE', undefined]] as const) {
      assert.equal((await request(target.id, suffix, method, body)).status, 403, 'missing runtime binding cannot remove persisted protected-account lifecycle restrictions')
    }
    assert.equal((await request(r.owner.id, '/password', 'PATCH', { password }, 0)).status, 200, 'verified target owner remains permitted during configuration loss')
    r.sessions[0] = await signInTestAccount(r.owner.email, password)
    const capability = await fetch(`${missing.url}/v1/kit-reviewers`, { headers: { Authorization: `Bearer ${r.sessions[0].token}` } })
    assert.equal(capability.status, 200)
    const roles: KitCapabilities = await capability.json()
    assert.equal(roles.canAppoint, false, 'persisted protection does not become a substitute role-authority configuration')
    assert.equal(roles.canReview, false)
    assert.equal((await request(r.staff.id, '/password', 'PATCH', { password }, 0)).status, 200, 'ordinary other-account management stays available during configuration loss')
  } finally { try { await missing?.cleanup() } finally { await r.cleanup() } }
})

test('a qualified definitive Auth rejection permits another real account request without an unknown-outcome hold', { timeout: 120000 }, async (t) => {
  const gateway = await accountGateway()
  const identity = await ownedIdentity()
  let r: Awaited<ReturnType<typeof valuableFixture>> | undefined
  try {
    r = await valuableFixture({ accountsFetch: gateway.fetch })
    const password = `Test-${randomUUID()}-aA1!`
    const user = await r.save<AppUser>('/v1/users', 'POST', { email: identity.email, password }, 1)
    identity.recordId(user.id)
    await r.save(`/v1/users/${user.id}`, 'DELETE', undefined, 1)
    gateway.observe(user.id)
    const input = { password: `Test-${randomUUID()}-aA1!` }
    const first = await r.request(`/v1/users/${user.id}/password`, 'PATCH', input, 1)
    assert.equal(gateway.outcomes[0]?.status, 404, 'the real provider must definitively reject this deleted owned target')
    assert.equal(gateway.outcomes[0]?.code, 'user_not_found', 'qualify the actual no-write machine code rather than guessing from a failed await')
    assert.equal(first.status, 503)
    const retry = await r.request(`/v1/users/${user.id}/password`, 'PATCH', input, 1)
    assert.equal(retry.status, 503, 'known no-write rejection must not turn the retry into a reservation conflict')
    assert.equal(gateway.writes(), 2, 'both permitted requests must really reach Auth after definitive no-write rejection')
    assert.equal(gateway.forwardedWrites(), 2)
    assert.equal(gateway.outcomes[1]?.status, 404)
    t.diagnostic('two actual Auth 404 user_not_found responses qualified; reservation did not fabricate an unknown effect')
  } finally { try { await identity.cleanup() } finally { try { await r?.cleanup() } finally { await gateway.cleanup() } } }
})
