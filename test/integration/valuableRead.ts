import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { unitStayFixture } from '../support/unitStays'

const original = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('targeted valuable HTTP read authenticates and isolates current history original checks and holds', { timeout: 120000 }, async () => {
  const f = await unitStayFixture(undefined, undefined, undefined, undefined, true)
  try {
    const other = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'OTHER-READ', assignedProjectId: null, status: 'Available', movement: undefined })
    const root = `/v1/valuable-units/${f.unit.id}`
    await f.json(root, 'PUT', { valuable: true, expectedRevision: 1 })
    await f.json(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const photo = await f.json('/v1/photos', 'POST', { extension: '.png', dataBase64: original })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'present' }], exceptionReason: null }
    await f.json(root + '/move', 'POST', { toProjectId: f.b.id, movement: f.event(1, f.a.id, '2026-11-04'), check })
    await f.json(root + '/move', 'POST', { toProjectId: null, movement: f.event(2, f.b.id, '2026-11-05'), check: { ...check, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }] } })
    await f.json(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Motor', 'Battery', 'Charger'] })
    const fleet: ValuableUnit[] = await f.json('/v1/valuable-units')
    assert.equal(fleet.length, 2, 'real two-unit fleet precondition')
    const state: ValuableUnit = await f.json(root)
    assert.equal(state.history.unit.id, f.unit.id, 'targeted read returns the requested immutable id')
    assert.deepEqual([state.history.revision, state.checks.length, state.holds.length, state.checklist.version], [3, 2, 1, 2], 'targeted read retains current revision original checks and hold')
    assert.equal(state.history.movements.length, 3)
    assert.deepEqual(state, fleet.find(unit => unit.history.unit.id === f.unit.id), 'targeted state preserves the same complete public facts as the fleet projection')
    assert.equal(state.checks[0].checklist.version, 1)
    assert.equal(await f.json(`/v1/photos/${state.checks[0].photoRefs[0]}`), `data:image/png;base64,${original}`, 'targeted history reopens exact original bytes')
    const ordinary: ValuableUnit = await f.json(`/v1/valuable-units/${other.id}`)
    assert.equal(ordinary.history.unit.id, other.id, 'targeted read must isolate the second requested unit')
    assert.equal(ordinary.valuable, false)
    assert.deepEqual([ordinary.history.revision, ordinary.checks.length, ordinary.holds.length], [0, 0, 0])
    assert.equal((await f.request(root, 'GET', undefined, '')).status, 401, 'targeted read must independently authenticate')
    assert.equal((await f.request(root, 'GET', undefined, 'Bearer invalid')).status, 401, 'forged bearer cannot read targeted state')
    assert.equal((await f.request('/v1/valuable-units/999999999')).status, 404, 'missing target must remain404 without a fleet fallback')
    for (const suffix of ['0', 'not-an-id', `${f.unit.id}/move`]) assert.equal((await f.request('/v1/valuable-units/' + suffix)).status, 404, 'wrong target/read route is not a fleet request')
    const after: ValuableUnit[] = await f.json('/v1/valuable-units')
    assert.deepEqual(after, fleet, 'targeted successful refused and missing reads leave public state unchanged')
  } finally { await f.cleanup() }
})
