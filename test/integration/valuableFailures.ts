import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('valuable check receipt failure rolls back photos history assignment and hold then retries identical input once', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null }
    const input = { movement: r.movement(), toProjectId: r.p.id, check }
    const before = await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')
    await r.database.db.exec(`CREATE SEQUENCE kit_failure_marker;
      CREATE FUNCTION fail_kit_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.operation LIKE 'valuable.move:%' THEN
          IF NOT EXISTS (SELECT 1 FROM kit_checks WHERE request_id = NEW.request_id) OR
             NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE request_id = NEW.request_id) THEN RAISE EXCEPTION 'unqualified failure'; END IF;
          PERFORM nextval('kit_failure_marker'); RAISE EXCEPTION 'qualified kit receipt failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_kit_receipt BEFORE INSERT ON unit_operation_requests FOR EACH ROW EXECUTE FUNCTION fail_kit_receipt()`)
    assert.equal((await r.request(root + '/move', 'POST', input)).status, 503, 'real receipt failure must be unsuccessful')
    assert.equal((await r.database.db.queryOne('SELECT is_called FROM kit_failure_marker'))?.is_called, true, 'fault qualifies earlier real check and movement writes')
    assert.deepEqual(await r.save('/v1/valuable-units', 'GET'), before, 'late check failure must roll back all public evidence and assignments')
    await r.database.db.exec('DROP TRIGGER fail_kit_receipt ON unit_operation_requests')
    const responses = await Promise.all([r.request(root + '/move', 'POST', input), r.request(root + '/move', 'POST', input)])
    assert.deepEqual(responses.map((v) => v.status), [200, 200], 'concurrent identical checks must return one logical completion')
    const first: ValuableUnit = await responses[0].json()
    assert.deepEqual(await responses[1].json(), first, 'concurrent retries retain original evidence actor and timestamp')
    assert.equal(first.checks.length, 1, 'retry must not duplicate the completed check')
    assert.equal(first.history.movements.length, 1, 'retry must not duplicate the actual movement')
    assert.equal((await r.request(root + '/move', 'POST', { ...input, toProjectId: r.q.id })).status, 409, 'changed intent cannot reuse a completed check request')
  } finally { await r.cleanup() }
})

test('real Storage read failure refuses outgoing yet preserves a physical return as incomplete held evidence', { timeout: 120000 }, async () => {
  let failing = false, qualified = 0
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (failing && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'fault must forward and receive the actual owned original Storage object')
      await response.arrayBuffer(); qualified++; throw new Error('Qualified lost Storage response')
    }
    return response
  } })
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null }
    const input = { movement: r.movement(), toProjectId: r.p.id, check }
    failing = true
    assert.equal((await r.request(root + '/move', 'POST', input)).status, 409, 'unavailable original bytes cannot complete an outgoing check')
    assert.ok(qualified > 0, 'intended real Storage failure seam was exercised')
    failing = false
    await r.save(root + '/move', 'POST', input)
    failing = true
    const result = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check })
    assert.equal(result.history.unit.assignedProjectId, null, 'Storage outage must not discard a physical return')
    assert.equal(result.holds.length, 1)
    assert.equal(result.checks.at(-1)?.complete, false, 'failed original-byte validation cannot fabricate completion')
    assert.deepEqual(result.checks.at(-1)?.unavailablePhotoRefs, [photo.reference], 'missing original bytes remain explicit in immutable return evidence')
  } finally { failing = false; await r.cleanup() }
})

test('slow real kit photo validation leaves the assignment lock free and revalidates changed original refs', { timeout: 120000 }, async () => {
  let hold = false
  let entered!: () => void, release!: () => void
  const received = new Promise<void>((resolve) => { entered = resolve })
  const gate = new Promise<void>((resolve) => { release = resolve })
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (hold && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'delayed original validation forwards a real successful Storage read')
      entered(); await gate
    }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const extra = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const input = { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null } }
    hold = true; pending = r.request(root + '/move', 'POST', input)
    await received
    let timer: ReturnType<typeof setTimeout> | undefined
    const unrelated = r.request('/v1/item-units', 'POST', { itemId: r.item.id, serialId: 'UNRELATED21', assignedProjectId: r.q.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null, movement: r.movement() })
    const outcome = await Promise.race([unrelated.then((r) => r.status), new Promise<number>((resolve) => { timer = setTimeout(() => resolve(-1), 5000) })])
    if (timer) clearTimeout(timer)
    if (outcome === -1) { release(); await unrelated }
    assert.equal(outcome, 201, 'original Storage reads must not hold the global assignment lock')
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: extra.reference, photoRefs: [extra.reference] })
    release()
    assert.equal((await pending).status, 409, 'locked capture rejects newly unverified original gallery refs')
    const state = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)!
    assert.equal(state.checks.length, 0, 'unverified changed references cannot leave a completed check')
  } finally { release(); await pending?.catch(() => undefined); await r.cleanup() }
})

test('cleanup winning after real photo validation prevents a completed check from pinning deleted bytes', { timeout: 120000 }, async () => {
  let hold = false
  let entered!: () => void, release!: () => void
  const received = new Promise<void>((resolve) => { entered = resolve })
  const gate = new Promise<void>((resolve) => { release = resolve })
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (hold && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'cleanup interleaving must forward a real successful original read')
      entered(); await gate
    }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const input = { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null } }
    hold = true; pending = r.request(root + '/move', 'POST', input)
    await received
    assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE')).status, 200, 'real cleanup must reserve and delete the uncommitted owned original')
    release()
    assert.equal((await pending).status, 409, 'cleanup reservation must prevent a completed kit check from retaining deleted original bytes')
    const current = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0]
    assert.equal(current.checks.length, 0)
    assert.equal(current.history.unit.assignedProjectId, null)
  } finally { release(); await pending?.catch(() => undefined); await r.cleanup() }
})

test('physical return survives cleanup winning after a real read without fabricating retained bytes', { timeout: 120000 }, async () => {
  let hold = false
  let entered!: () => void, release!: () => void
  const received = new Promise<void>((resolve) => { entered = resolve })
  const gate = new Promise<void>((resolve) => { release = resolve })
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (hold && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'return cleanup interleaving forwards the actual new original read')
      entered(); await gate
    }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer approves incomplete outgoing' } })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    hold = true
    pending = r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null } })
    await received
    assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE')).status, 200, 'cleanup must really retire the uncommitted new return photo')
    release()
    const response = await pending
    assert.equal(response.status, 200, 'retired original keys must not discard a physical return')
    const returned: ValuableUnit = await response.json()
    assert.equal(returned.history.unit.assignedProjectId, null)
    assert.equal(returned.holds.length, 1)
    assert.equal(returned.checks.at(-1)?.complete, false, 'a cleanup-retired original cannot fabricate a complete return check')
    assert.deepEqual(returned.checks.at(-1)?.retiredPhotoRefs, [photo.reference], 'the actual winning deletion reservation remains explicit')
    hold = false
    assert.equal(await r.save(`/v1/photos/${photo.reference}`, 'GET'), null)
  } finally { release(); await pending?.catch(() => undefined); await r.cleanup() }
})
