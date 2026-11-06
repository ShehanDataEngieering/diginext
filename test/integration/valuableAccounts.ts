import { ownedIdentity } from '../support/ownedIdentity'
import type { AppUser } from '../../src/shared/ipc'
import { signInTestAccount } from '../support/authAccount'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { KitCapabilities } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'

test('reviewer appointment revocation and protected account lifecycle require current trusted capability', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const appointment = { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Assigned kit reviewer' }
    await r.save('/v1/kit-reviewers', 'POST', appointment)
    await r.save(`/v1/valuable-units/${r.unit.id}/checklist`, 'POST', { expectedVersion: 0, components: ['Reviewer-defined component'] }, 2)
    assert.equal((await r.save<KitCapabilities>('/v1/kit-reviewers', 'GET', undefined, 2)).canReview, true, 'a designated real account gains reviewer capability')
    for (const target of [r.owner, r.reviewer]) {
      for (const [suffix, method, body] of [['/password', 'PATCH', { password: `Test-${randomUUID()}-aA1!` }], ['/disabled', 'PATCH', { disabled: true }], ['', 'DELETE', undefined]] as const) {
        const response = await r.request(`/v1/users/${target.id}${suffix}`, method, body, 1)
        assert.equal(response.status, 403, 'ordinary staff cannot take over or disable/delete a protected principal')
      }
    }
    const password = `Test-${randomUUID()}-aA1!`
    assert.equal((await r.request(`/v1/users/${r.reviewer.id}/password`, 'PATCH', { password }, 2)).status, 200, 'verified protected account owner may reset its own password')
    r.sessions[2] = await signInTestAccount(r.reviewer.email, password)
    assert.equal((await r.request(`/v1/users/${r.reviewer.id}/disabled`, 'PATCH', { disabled: false })).status, 200, 'Avishka may manage a protected reviewer account')
    assert.equal((await r.request(`/v1/users/${r.staff.id}/password`, 'PATCH', { password })).status, 200, 'ordinary account management remains available')
    assert.equal((await r.request('/v1/kit-reviewers', 'POST', { ...appointment, requestId: randomUUID(), subject: r.staff.id }, 2)).status, 403, 'reviewer authority does not include appointment')
    await r.save('/v1/kit-reviewers', 'POST', { ...appointment, requestId: randomUUID(), designated: false, reason: 'Review duty ended' })
    assert.equal((await r.save<KitCapabilities>('/v1/kit-reviewers', 'GET', undefined, 2)).canReview, false, 'revoked reviewer cannot retain a stale token grant')
    const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Attempted stale approval' }
    assert.equal((await r.request(`/v1/valuable-units/${r.unit.id}/move`, 'POST', { movement: r.movement(), toProjectId: r.p.id, check }, 2)).status, 403, 'revoked reviewer cannot approve incomplete outgoing with a still-valid token')
  } finally { await r.cleanup() }
})

for (const authority of ['missing', 'issuer', 'subject'] as const) test(`kit authority fails closed for ${authority} binding`, { timeout: 90000 }, async () => {
  const r = await valuableFixture({ authority })
  try {
    const c = await r.save<KitCapabilities>('/v1/kit-reviewers', 'GET')
    assert.equal(c.canAppoint, false, 'missing or mismatched issuer/subject cannot bootstrap authority')
    assert.equal(c.canReview, false)
    assert.equal((await r.request('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.staff.id, designated: true, reason: 'Forged bootstrap', email: r.owner.email, isAdmin: true, user_metadata: { reviewer: true } })).status, 403, 'body metadata cannot grant reviewer authority')
  } finally { await r.cleanup() }
})


test('ordinary account management remains available and the verified protected target owner may delete itself', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  const identity = await ownedIdentity()
  try {
    const password = `Test-${randomUUID()}-aA1!`
    const user = await r.save<AppUser>('/v1/users', 'POST', { email: identity.email, password }, 1)
    identity.recordId(user.id)
    assert.equal((await r.request(`/v1/users/${user.id}/password`, 'PATCH', { password }, 1)).status, 200, 'ordinary staff retain management of an unprotected other account')
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: user.id, designated: true, reason: 'Temporary kit reviewer' })
    const session = await signInTestAccount(identity.email, password)
    const response = await fetch(`${r.service.url}/v1/users/${user.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.token}` } })
    assert.equal(response.status, 200, 'verified protected target owner may delete its own account')
    assert.equal((await r.request('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: user.id, designated: false, reason: 'Remove deleted reviewer designation' })).status, 200, 'Avishka can remove the designation of a deleted reviewer')
  } finally { try { await identity.cleanup() } finally { await r.cleanup() } }
})
