import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'

test('physical return survives a checklist change with original submitted facts and an explicit pending hold', { timeout: 90000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: 'Reviewer approves transit with overview still missing' }
    const outgoing = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    assert.equal(outgoing.checks[0].complete, false, 'approved incomplete exception must not fabricate completion')
    assert.equal(outgoing.checks[0].exception?.reason, check.exceptionReason)
    await r.save(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Motor', 'Battery'] })
    const response = await r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, exceptionReason: null } }, 1)
    assert.equal(response.status, 200, 'stale checklist must not discard a real physical return')
    const returned: ValuableUnit = await response.json()
    assert.equal(returned.history.unit.assignedProjectId, null)
    assert.equal(returned.holds.length, 1, 'incomplete physical return must create a Review Hold')
    assert.equal(returned.checks.at(-1)?.complete, false)
    assert.ok(returned.checks.at(-1)?.missingFacts.includes('Checklist changed since capture'), 'stale return evidence remains explicitly incomplete')
  } finally { await r.cleanup() }
})

test('marking an already assigned unit valuable preserves repeated known stays without fabricating earlier checks', { timeout: 90000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root, 'PUT', { valuable: false, expectedRevision: 0 })
    await r.save('/v1/item-units/move', 'POST', r.move(r.p.id))
    await r.save('/v1/item-units/move', 'POST', r.move(r.q.id, r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-03', eventOrder: 1 })))
    await r.save('/v1/item-units/move', 'POST', r.move(r.p.id, r.movement({ expectedRevision: 2, fromProjectId: r.q.id, eventDate: '2026-11-03', eventOrder: 2 })))
    const marked = await r.save<ValuableUnit>(root, 'PUT', { valuable: true, expectedRevision: 3 })
    assert.equal(marked.checks.length, 0, 'valuable designation cannot invent checks for earlier assigned movements')
    assert.equal(marked.history.stays.length, 3, 'valuable view retains separate repeat project visits')
    assert.deepEqual(marked.history.stays.slice(0, 2).map((s) => s.days), [2, 0], 'valuable view keeps date difference and same-day zero')
    assert.equal(marked.history.unit.assignedProjectId, r.p.id)
    assert.equal(marked.history.today, new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
  } finally { await r.cleanup() }
})
