import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { reminderFixture, insuranceInput } from '../support/reminders'
import { accountGateway } from '../support/accountGateway'
import { signInTestAccount } from '../support/authAccount'
import type { Item, ItemUnitWithDetails, Project, ValuableUnit, Vehicle } from '../../src/shared/ipc'

type Fixture = Awaited<ReturnType<typeof reminderFixture>>
async function heldKit(r: Fixture) {
  const project = await r.create<Project>('/v1/projects', { name: 'Combined14 site', location: null, updatedBy: null, lastUpdatedDate: null })
  const item = await r.create<Item>('/v1/items', { category: 'Combined14', name: 'Reviewed drill', initialStock: 0 })
  const unit = await r.create<ItemUnitWithDetails>('/v1/item-units', { itemId: item.id, serialId: 'COMBINED14', assignedProjectId: project.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
    movement: { requestId: randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Responsible staff' }, reason: '' } })
  const path = `/v1/valuable-units/${unit.id}`
  await r.request(path, 'PUT', { valuable: true, expectedRevision: 1 }).then(p => assert.equal(p.status, 200))
  await r.create(path + '/checklist', { expectedVersion: 0, components: ['Motor', 'Battery'] })
  const state = await r.create<ValuableUnit>(path + '/move', { toProjectId: null,
    movement: { requestId: randomUUID(), expectedRevision: 1, fromProjectId: project.id, eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Responsible staff' }, reason: '' },
    check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }], exceptionReason: null } })
  assert.equal(state.holds.length, 1)
  const release = () => ({ requestId: randomUUID(), holdId: state.holds[0].id, expectedRevision: 2, decision: 'as-is', reason: 'Limited duty explicitly accepted', condition: 'Battery missing; motor usable', expectedCorrectionVersion: 0 })
  const correction = () => ({ requestId: randomUUID(), checkRequestId: state.holds[0].requestId, expectedVersion: 0, reason: 'Separate case inspected', condition: 'Battery found separately', answers: [{ component: 'Battery', status: 'present' }], photoRefs: [] })
  return { path, state, release, correction, read: async () => (await r.read<ValuableUnit[]>('/v1/valuable-units'))[0] }
}

test('ordered14 keeps reminder and kit powers independent while no-effect denial permits one healthy self reset and reviewed release', { timeout: 180000 }, async () => {
  let effects = 0
  const r = await reminderFixture({ both: true, accountsFetch: async (input, init) => {
    if (['PUT', 'DELETE'].includes(init?.method ?? '')) effects++
    return fetch(input, init)
  } })
  try {
    const kit = await heldKit(r)
    await r.create('/v1/reminder-authority', { requestId: randomUUID(), expectedRevision: 0, subject: r.staff.id, active: true })
    await r.create('/v1/kit-reviewers', { requestId: randomUUID(), subject: r.ordinary.id, designated: true, reason: 'Independent reviewer' })
    assert.equal((await r.request(kit.path + '/release', 'POST', kit.release(), 'staff')).status, 403, 'reminder maintenance never grants hold release')
    const vehicle = await r.create<Vehicle>('/v1/vehicles', { registrationNumber: 'COMBINED14', vehicleType: 'Van', owner: 'Diginext' })
    assert.equal((await r.request(`/v1/vehicles/${vehicle.id}/deadlines`, 'POST', insuranceInput(), 'ordinary')).status, 403, 'kit review never grants deadline maintenance')
    const correction = await r.create<ValuableUnit>(kit.path + '/corrections', kit.correction(), 'staff')
    assert.deepEqual(correction.checks, kit.state.checks, 'ordinary correction preserves original check facts in the combined service')
    assert.deepEqual(correction.holds, kit.state.holds, 'reminder-only staff correction cannot release a hold')
    const password = 'Combined14-owned-self-password!'
    assert.equal((await r.request(`/v1/users/${r.ordinary.id}/password`, 'PATCH', { password }, 'staff')).status, 403)
    assert.equal(effects, 0, 'protected denial has no provider effect before healthy retry')
    assert.equal((await r.request(`/v1/users/${r.ordinary.id}/password`, 'PATCH', { password }, 'ordinary')).status, 200, 'verified kit account owner retains healthy self reset')
    assert.equal(effects, 1, 'both guards invoke one provider callback for healthy self reset')
    r.sessions[2] = await signInTestAccount(r.ordinary.email, password)
    const saved = await r.create<ValuableUnit>(kit.path + '/release', { ...kit.release(), expectedCorrectionVersion: 1 }, 'ordinary')
    assert.equal(saved.holds.length, 0, 'fresh verified kit reviewer can release after confirmed self reset')
    assert.deepEqual(saved.checks, kit.state.checks)
    assert.deepEqual(saved.corrections, correction.corrections)
    assert.equal(saved.releases[0].entryPrincipal.subject, r.ordinary.id)
  } finally { await r.cleanup() }
})

test('ordered14 unknown same Auth effect holds both capabilities and refuses release correction and automatic replay', { timeout: 180000 }, async () => {
  const gateway = await accountGateway()
  let r: Fixture | undefined
  try {
    r = await reminderFixture({ both: true, accountsFetch: gateway.fetch })
    const kit = await heldKit(r)
    await r.create('/v1/kit-reviewers', { requestId: randomUUID(), subject: r.staff.id, designated: true, reason: 'Dual capability subject' })
    await r.create('/v1/reminder-authority', { requestId: randomUUID(), expectedRevision: 0, subject: r.staff.id, active: true })
    gateway.holdNextReset(r.staff.id)
    const password = 'Combined14-owned-late-effect!'
    assert.equal((await r.request(`/v1/users/${r.staff.id}/password`, 'PATCH', { password })).status, 503)
    assert.equal(await gateway.flush(), 200, 'same captured request really changes the owned Auth password')
    r.sessions[1] = await signInTestAccount(r.staff.email, password)
    assert.equal((await r.request(kit.path + '/release', 'POST', kit.release(), 'staff')).status, 409, 'unknown Auth effect cannot release held kit through new route')
    assert.equal((await r.request(kit.path + '/corrections', 'POST', kit.correction(), 'staff')).status, 409, 'unknown Auth effect cannot append evidence through new route')
    assert.equal((await r.database.db.queryOne('SELECT in_flight AS held FROM kit_account_actions WHERE subject=?', [r.staff.id]))?.held, true, 'unknown effect keeps the kit durable hold')
    assert.equal((await r.database.db.queryOne('SELECT reservation IS NOT NULL AS held FROM reminder_account_lifecycle WHERE issuer=? AND subject=?', [r.issuer, r.staff.id]))?.held, true, 'unknown effect keeps the independent reminder durable hold')
    assert.equal((await r.request(`/v1/users/${r.staff.id}/password`, 'PATCH', { password })).status, 409)
    assert.equal(gateway.writes(), 1)
    assert.equal(gateway.forwardedWrites(), 1, 'combined guards never replay the actual unknown provider mutation')
    assert.deepEqual(await kit.read(), kit.state, 'denied unknown actor preserves originals hold history and all appended event lists')
    const saved = await r.create<ValuableUnit>(kit.path + '/release', kit.release())
    assert.equal(saved.holds.length, 0, 'independent current owner retains explicit review authority')
  } finally { try { await gateway.flush() } finally { try { await r?.cleanup() } finally { await gateway.cleanup() } } }
})

for (const kind of ['release', 'corrections'] as const) test(`ordered14 completed password change invalidates an earlier real ${kind} actor lookup without holding movement locks`, { timeout: 180000 }, async () => {
  let target = '', armed = false, release = () => {}, reached = () => {}
  const gate = new Promise<void>(resolve => { release = resolve }), atGate = new Promise<void>(resolve => { reached = resolve })
  const r = await reminderFixture({ both: true, accountsFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (armed && String(input).endsWith('/' + target) && init?.method === 'GET') { armed = false; reached(); await gate }
    return response
  } })
  let pending: Promise<Response> | undefined
  try {
    const kit = await heldKit(r)
    target = r.staff.id
    await r.create('/v1/kit-reviewers', { requestId: randomUUID(), subject: target, designated: true, reason: 'Current reviewer' })
    armed = true
    pending = r.request(kit.path + '/' + kind, 'POST', kind === 'release' ? kit.release() : kit.correction(), 'staff')
    await Promise.race([atGate, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Actual actor lookup did not reach gate')), 15000).unref())])
    const password = 'Combined14-owned-version-change!'
    assert.equal((await r.request(`/v1/users/${target}/password`, 'PATCH', { password })).status, 200, 'real account callback completes outside movement locks')
    r.sessions[1] = await signInTestAccount(r.staff.email, password)
    release()
    assert.equal((await pending).status, 403, 'completed account effect rejects earlier review actor verification')
    assert.deepEqual(await kit.read(), kit.state, 'stale review actor commits no event or hold change')
    const saved = await r.create<ValuableUnit>(kit.path + '/' + kind, kind === 'release' ? kit.release() : kit.correction(), 'staff')
    assert.equal(kind === 'release' ? saved.releases.length : saved.corrections.length, 1, 'fresh current actor succeeds after completed account change')
  } finally { release(); try { await pending } finally { await r.cleanup() } }
})
