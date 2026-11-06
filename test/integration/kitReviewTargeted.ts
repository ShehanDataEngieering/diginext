import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { valuableFixture } from '../support/valuable'
import type { ItemUnitWithDetails, ValuableUnit } from '../../src/shared/ipc'

// Same small, real PNG used by the existing evidence journeys.
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
test('targeted reviewed kit state retains immutable originals corrections and separate later holds with exact fleet parity', { timeout: 180000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    const other = await r.save<ItemUnitWithDetails>('/v1/item-units', 'POST', { itemId: r.item.id, serialId: 'OTHER14', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null })
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }], exceptionReason: 'Reviewed limited-duty transit' }
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    await r.save(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, exceptionReason: null } })
    const read = async () => {
      const state = await r.save<ValuableUnit>(root, 'GET')
      const fleet = await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')
      assert.equal(state.history.unit.id, r.unit.id, 'targeted reviewed state retains the requested immutable identity')
      assert.deepEqual(state, fleet.find(v => v.history.unit.id === r.unit.id), 'target and retained fleet expose identical current review and original facts')
      return state
    }
    const held = await read(), holdRows = (await r.database.db.query('SELECT * FROM kit_holds WHERE unit_id=? ORDER BY id', [r.unit.id])).rows
    assert.equal(held.holds.length, 1)
    assert.equal((await fetch(r.service.url + root)).status, 401, 'targeted reviewed facts require independent service authentication')
    assert.equal((await fetch(r.service.url + root, { headers: { Authorization: 'Bearer invalid' } })).status, 401)
    assert.equal((await r.request(root + '/release', 'POST', { requestId: randomUUID(), holdId: held.holds[0].id, expectedRevision: 2, decision: 'as-is', reason: 'Denied ordinary release', condition: 'Missing Battery' }, 1)).status, 403)
    await r.save(root + '/corrections', 'POST', { requestId: randomUUID(), checkRequestId: held.holds[0].requestId, expectedVersion: 0, reason: 'Separate case inspected', condition: 'Battery recovered separately', answers: [{ component: 'Battery', status: 'present' }], photoRefs: [photo.reference] }, 1)
    const corrected = await read()
    assert.deepEqual(corrected.checks, held.checks, 'targeted corrections preserve independently visible original completed checks')
    assert.deepEqual(corrected.holds, held.holds, 'targeted correction cannot implicitly release the current hold')
    assert.equal(corrected.corrections[0].entryActor, r.staff.email)
    assert.equal(corrected.history.corrections.length, 0)
    const release = { requestId: randomUUID(), holdId: held.holds[0].id, expectedRevision: 2, expectedCorrectionVersion: 1, decision: 'as-is', reason: 'Explicit limited duty decision', condition: 'Original missing Battery retained' }
    await r.save(root + '/release', 'POST', release)
    const reviewed = await read()
    assert.equal(reviewed.holds.length, 0, 'targeted current state excludes only the explicitly released hold')
    assert.deepEqual(reviewed.checks, held.checks)
    assert.deepEqual(reviewed.corrections, corrected.corrections)
    assert.equal(reviewed.releases[0].holdId, held.holds[0].id)
    assert.deepEqual((await r.database.db.query('SELECT * FROM kit_holds WHERE unit_id=? ORDER BY id', [r.unit.id])).rows, holdRows, 'release preserves immutable historical hold rows')
    const isolated = await r.save<ValuableUnit>(`/v1/valuable-units/${other.id}`, 'GET')
    assert.equal(isolated.history.unit.id, other.id, 'targeted review read isolates the second requested unit')
    assert.deepEqual([isolated.checks, isolated.holds, isolated.releases, isolated.corrections], [[], [], [], []])
    const complete = { ...check, exceptionReason: null, answers: check.answers.map(a => ({ ...a, status: 'present' })) }
    await r.save(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 2, eventDate: '2026-11-03' }), toProjectId: r.p.id, check: complete })
    await r.save(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 3, fromProjectId: r.p.id, eventDate: '2026-11-04' }), toProjectId: null, check: { ...check, exceptionReason: null } })
    await r.save(root + '/release', 'POST', release)
    const later = await read()
    assert.equal(later.holds.length, 1, 'targeted new hold survives an identical old release retry')
    assert.notEqual(later.holds[0].id, held.holds[0].id)
    assert.deepEqual(later.checks.slice(0, held.checks.length), held.checks)
    assert.deepEqual(later.releases, reviewed.releases)
    assert.equal((await r.database.db.query('SELECT * FROM kit_holds WHERE unit_id=?', [r.unit.id])).rowCount, 2)
    assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE')).status, 409)
    assert.equal(await r.save(`/v1/photos/${photo.reference}`, 'GET'), `data:image/png;base64,${png}`, 'targeted review keeps exact historical original bytes pinned')
  } finally { await r.cleanup() }
})
