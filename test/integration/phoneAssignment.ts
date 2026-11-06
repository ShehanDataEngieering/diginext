import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { valuableFixture } from '../support/valuable'
import { unitStayFixture } from '../support/unitStays'
import type { ValuableUnit } from '../../src/shared/ipc'
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('phone HTTP denies valuable and held forged-state bypasses and preserves pinned originals', { timeout: 180000 }, async () => {
 const r = await valuableFixture()
 try {
  const root = `/v1/valuable-units/${r.unit.id}`, path = `/v1/item-units/${r.unit.id}`
  await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
  const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
  const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null }
  const original = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
  const intent = () => ({ serialId: 'KIT21', toProjectId: r.q.id, optionalPhotoRef: null,
   movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }) })
  const baseline = await r.save('/v1/valuable-units', 'GET')
  const transfer = await r.request(path + '/assignment', 'POST', { ...intent(), valuable: false, is_valuable: false, holds: [], check, actor: 'forged', principal: { subject: r.owner.id }, user_metadata: { reviewer: true } }, 1)
  assert.equal(transfer.status, 409, 'phone valuable transfer must require a real trusted completed check')
  assert.match((await transfer.json()).error, /valuable|kit/i)
  assert.deepEqual(await r.save('/v1/valuable-units', 'GET'), baseline, 'forged phone state cannot mutate valuable evidence or history')
  assert.equal((await r.request(path, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: r.q.id, status: 'In Use', auditDate: null, remarks: 'forged alternate', photoEvidenceRef: null, movement: intent().movement }, 1)).status, 409, 'alternate unit edit must retain the checked21 guard')
  assert.equal((await r.request('/v1/item-units/move', 'POST', r.move(r.q.id, intent().movement), 1)).status, 409, 'alternate bulk route must retain the checked21 guard')
  const held = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, answers: [{ component: 'Motor', status: 'missing' }] } })
  assert.equal(held.holds.length, 1, 'precondition is an actual checked21 physical return and hold')
  const beforeHold = await r.save('/v1/valuable-units', 'GET')
  const response = await r.request(path + '/assignment', 'POST', { ...intent(), movement: r.movement({ expectedRevision: 2, eventDate: '2026-11-03' }), valuable: false, hold: false, holds: [], check: { complete: true }, photoRefs: [] }, 1)
  assert.equal(response.status, 409, 'phone held assignment must use trusted hold state, never caller flags')
  assert.match((await response.json()).error, /Review Hold/)
  assert.deepEqual(await r.save('/v1/valuable-units', 'GET'), beforeHold, 'held phone denial preserves public state')
  assert.equal((await r.request(root, 'PUT', { valuable: false, expectedRevision: 2 }, 1)).status, 409, 'unmarking cannot clear a hold')
  assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE', undefined, 1)).status, 409, 'completed kit originals remain owned after phone denials')
  assert.equal(await r.save(`/v1/photos/${photo.reference}`, 'GET'), `data:image/png;base64,${png}`, 'pinned original bytes survive composed route attempts')
  assert.equal(original.checks.length, 1)
 } finally { await r.cleanup() }
})

test('phone HTTP authenticates before malformed body', { timeout: 120000 }, async () => {
 const f = await unitStayFixture()
 try {
  const path = f.path + '/assignment', url = new URL((await f.request('/v1/projects')).url).origin
  const before = await f.history()
  const denied = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{ malformed' })
  assert.equal(denied.status, 401, 'phone authentication denial must precede body parsing')
  assert.equal((await f.request(path, 'POST', {}, 'Bearer invalid')).status, 401, 'forged bearer cannot operate phone assignment')
  assert.deepEqual(await f.history(), before)
 } finally { await f.cleanup() }
})

test('phone HTTP refuses an optional original that does not actually exist', { timeout: 120000 }, async () => {
 const f = await unitStayFixture()
 try {
  const ref = `photo-${Date.now()}-${randomUUID().replaceAll('-', '')}.png`
  assert.equal(await f.json(`/v1/photos/${ref}`), null, 'precondition: successful real Storage lookup confirms absence')
  const before = await f.history()
  const response = await f.request(f.path + '/assignment', 'POST', { serialId: f.unit.serialId, toProjectId: f.b.id, optionalPhotoRef: ref, movement: f.event(1, f.a.id, '2026-11-05') })
  assert.equal(response.status, 409, 'phone save cannot claim optional evidence whose original bytes do not exist')
  assert.deepEqual(await f.history(), before)
 } finally { await f.cleanup() }
})
