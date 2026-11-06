import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'

test('Avishka can revoke a disabled reviewer without treating revocation as a new active-account grant', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const designation = { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Kit duty' }
    await r.save('/v1/kit-reviewers', 'POST', designation)
    assert.equal((await r.request(`/v1/users/${r.reviewer.id}/disabled`, 'PATCH', { disabled: true })).status, 200, 'owner really disables the protected reviewer')
    const revoke = await r.request('/v1/kit-reviewers', 'POST', { ...designation, requestId: randomUUID(), designated: false, reason: 'Remove inactive reviewer designation' })
    assert.equal(revoke.status, 200, 'Avishka must be able to remove the designation of an inactive reviewer')
    assert.equal((await revoke.json()).reviewers.length, 0)
  } finally { await r.cleanup() }
})

test('valuable completed and pending checks snapshot the provider-verified responsible account separately from entry actor', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const assignedBy = { kind: 'account' as const, accountId: r.staff.id, name: 'Client-forged responsible label' }
    const outgoing = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ assignedBy }), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer-approved incomplete outgoing' } })
    assert.equal(outgoing.history.movements[0].assignedBy?.name, r.staff.email, 'real provider resolution qualifies the responsible-account precondition')
    assert.equal(outgoing.checks[0].movement.assignedBy.name, r.staff.email, 'completed kit snapshot must preserve the verified responsible-account name')
    assert.equal(outgoing.checks[0].entryActor, r.owner.email, 'entry actor remains independently verified and separate from responsible person')
    await r.save('/v1/item-units/move', 'POST', r.move(null, r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02', assignedBy })))
    const pending = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0].checks.at(-1)!
    assert.equal(pending.complete, false)
    assert.equal(pending.movement.assignedBy.name, r.staff.email, 'pending return snapshots must also preserve provider-verified responsible facts')
  } finally { await r.cleanup() }
})
