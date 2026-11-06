import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

test('restored completeness and usability permits explicit release and a fresh checked reassignment', { timeout: 120000 }, async () => {
  const r = await valuableFixture({ prepareDatabase: addKitReviews })
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=' })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'present' }], exceptionReason: null }
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    const held = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }] } })
    const input = { requestId: randomUUID(), holdId: held.holds[0].id, expectedRevision: 2, expectedCorrectionVersion: 0, decision: 'restored', reason: 'Battery returned separately', condition: 'All original parts inspected and usable', restoration: check }
    for (const bad of [{ ...check, photoRefs: [] }, { ...check, answers: [{ component: 'Motor', status: 'damaged' }, { component: 'Battery', status: 'present' }] }]) assert.equal((await r.request(root + '/release', 'POST', { ...input, requestId: randomUUID(), restoration: bad })).status, 409, 'incomplete or damaged restored evidence cannot release the hold')
    await r.save(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Motor'] })
    assert.equal((await r.request(root + '/release', 'POST', { ...input, restoration: { ...check, checklistVersion: 2, answers: [{ component: 'Motor', status: 'present' }] } })).status, 409, 'removing an original missing component from the current list cannot claim restored completeness')
    const restoredPhoto = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=' })
    input.restoration = { ...check, checklistVersion: 2, photoRefs: [restoredPhoto.reference] }
    await r.database.db.exec(`CREATE SEQUENCE restored_pin_fault_seen; CREATE FUNCTION fail_restored_pin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM nextval('restored_pin_fault_seen'); RAISE EXCEPTION 'Owned restored pin fault'; END $$; CREATE TRIGGER fail_restored_pin AFTER INSERT ON kit_release_photos FOR EACH ROW EXECUTE FUNCTION fail_restored_pin()`)
    assert.equal((await r.request(root + '/release', 'POST', input)).status, 503, 'late restored-photo pin failure must not release the hold')
    assert.equal((await r.database.db.queryOne('SELECT is_called FROM restored_pin_fault_seen'))?.is_called, true, 'fault must follow actual restored evidence and pin writes')
    assert.equal((await r.save<ValuableUnit[]>('/v1/valuable-units','GET'))[0].releases.length, 0, 'failed restored pin must roll back its release event')
    await r.database.db.exec('DROP TRIGGER fail_restored_pin ON kit_release_photos')
    assert.equal((await r.request(root + '/release', 'POST', input)).status, 200, 'restored complete usable evidence must permit explicit reviewer release')
    assert.equal((await r.request(`/v1/photos/${restoredPhoto.reference}`, 'DELETE')).status, 409, 'restored review evidence owns its new original photo indefinitely')
    const response = await r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 2, eventDate: '2026-11-03' }), toProjectId: r.q.id, check: { ...check, checklistVersion: 2, answers: [{ component: 'Motor', status: 'present' }] } })
    assert.equal(response.status, 200, 'released hold must allow a fresh checked outgoing movement')
    const moved: ValuableUnit = await response.json()
    assert.equal(moved.history.unit.assignedProjectId, r.q.id, 'reviewed release allows actual reassignment with a new outgoing check')
    assert.deepEqual(moved.checks.slice(0,2), held.checks, 'restored release must preserve original missing-part evidence')
  } finally { await r.cleanup() }
})
