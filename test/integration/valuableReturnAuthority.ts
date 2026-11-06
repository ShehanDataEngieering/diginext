import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'

for (const scenario of ['revoked', 'empty reason'] as const) test(`physical return is recorded without an unauthorized exception for ${scenario} approval`, { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Kit duty' })
    const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer-approved outgoing exception' }
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check }, 2)
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: false, reason: 'Review duty ended' })
    const requestedReason = scenario === 'revoked' ? 'Stale approval request after review duty ended' : ''
    const response = await r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, exceptionReason: requestedReason } }, scenario === 'revoked' ? 2 : 0)
    assert.equal(response.status, 200, 'an unapproved exception request must not discard the physical return')
    const returned: ValuableUnit = await response.json()
    assert.equal(returned.history.unit.assignedProjectId, null)
    assert.equal(returned.holds.length, 1)
    assert.equal(returned.checks.at(-1)?.exception, null, 'a revoked reviewer or empty reason cannot become an approved exception')
    assert.equal(returned.checks.at(-1)?.submittedCheck?.exceptionReason, requestedReason, 'the original unapproved request remains explicit')
    assert.equal(returned.checks.at(-1)?.complete, false)
  } finally { await r.cleanup() }
})
