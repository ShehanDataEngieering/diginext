import assert from 'node:assert/strict'
import type { ValuableUnit } from '../../src/shared/ipc'
import { test } from 'node:test'
import { valuableFixture } from '../support/valuable'

test('valuable outgoing cannot bypass the check through the existing bulk assignment entry point', { timeout: 90000 }, async () => {
  const r = await valuableFixture()
  try {
    const response = await r.request('/v1/item-units/move', 'POST', r.move(r.p.id))
    assert.equal(response.status, 409, 'valuable outgoing must refuse an assignment without its required condition check')
    const units = await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')
    assert.equal(units[0].history.unit.assignedProjectId, null, 'refused outgoing must preserve the source assignment')
  } finally { await r.cleanup() }
})

const original = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('complete kit outgoing transfer return holds and immutable photos persist through real service operations', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: original })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'present' }], exceptionReason: null }
    let input = { movement: r.movement(), toProjectId: r.p.id, check }
    const first = await r.save<ValuableUnit>(root + '/move', 'POST', input, 1)
    assert.equal(first.history.unit.assignedProjectId, r.p.id, 'complete outgoing records the actual destination')
    assert.equal(first.checks[0].entryActor, r.staff.email, 'check actor comes from real verified provider identity')
    assert.equal(first.checks[0].complete, true)
    assert.deepEqual(await r.save(root + '/move', 'POST', input, 1), first, 'identical check retry returns its original movement evidence')
    input = { ...input, movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-03' }), toProjectId: r.q.id }
    const transferred = await r.save<ValuableUnit>(root + '/move', 'POST', input, 1)
    assert.equal(transferred.history.unit.assignedProjectId, r.q.id)
    assert.equal(transferred.history.stays[0].days, 2, 'project days are date differences with no inclusive extra day')
    const returned = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 2, fromProjectId: r.q.id, eventDate: '2026-11-04' }), toProjectId: null, check: { ...check, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }] } }, 1)
    assert.equal(returned.history.unit.assignedProjectId, null, 'problematic physical return must always be recorded')
    assert.equal(returned.holds.length, 1, 'missing returned component creates a persistent Review Hold')
    assert.deepEqual(returned.holds[0].reasons, ['missing: Battery'])
    assert.equal((await r.request('/v1/item-units/move', 'POST', r.move(r.p.id, r.movement({ expectedRevision: 3, eventDate: '2026-11-05' })))).status, 409, 'Review Hold blocks the existing bulk assignment entry point')
    assert.equal((await r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 3, eventDate: '2026-11-05' }), toProjectId: r.p.id, check })).status, 409, 'a fresh complete check cannot automatically clear a hold')
    assert.equal((await r.request(root, 'PUT', { valuable: false, expectedRevision: 3 })).status, 409, 'removing valuable designation cannot bypass an active hold')
    await r.save(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Changed current checklist'] })
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Retired-Damaged', auditDate: null, remarks: 'Retired later', photoRefs: [], photoEvidenceRef: null })
    const after = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0]
    assert.deepEqual(after.checks, returned.checks, 'gallery checklist changes and retirement cannot rewrite completed checks')
    assert.equal(after.holds.length, 1, 'retirement and checklist changes never clear holds')
    assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE')).status, 409, 'completed kit evidence owns original photos indefinitely')
    const bytes = await r.save<string>(`/v1/photos/${photo.reference}`, 'GET')
    assert.equal(bytes.split(',')[1], original, 'public historical photo read retains the actual original bytes')
  } finally { await r.cleanup() }
})

test('required overview photo clear confirmation and every expected component independently block outgoing without approval', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: original })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'present' }], exceptionReason: null }
    for (const [name, change] of [['overview photo', { photoRefs: [] }], ['clear confirmation', { overviewConfirmed: false }], ['expected component', { answers: [check.answers[0]] }], ['damaged kit', { answers: [check.answers[0], { component: 'Battery', status: 'damaged' }] }]] as const) {
      assert.equal((await r.request(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { ...check, ...change } }, 1)).status, 409, `${name} must independently prevent an unapproved valuable outgoing`)
    }
    assert.equal((await r.request(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { ...check, photoRefs: [], exceptionReason: '' } })).status, 400, 'approved incomplete exceptions require a nonempty reason')
    const current = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0]
    assert.equal(current.checks.length, 0, 'refused checks cannot leave false completed evidence')
    assert.equal(current.history.revision, 0)
  } finally { await r.cleanup() }
})
