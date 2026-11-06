import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { BillContextHistory, Vehicle, VehicleHistory } from '../../src/shared/ipc'
import { maintenanceFixture, billInput } from '../support/maintenance'

async function fixture() {
  const r = await maintenanceFixture()
  try {
    const a = await r.create<{ id: number }>('/v1/projects', { name: 'Context A', location: null, updatedBy: null, lastUpdatedDate: null })
    const b = await r.create<{ id: number }>('/v1/projects', { name: 'Context B', location: null, updatedBy: null, lastUpdatedDate: null })
    const v = await r.create<Vehicle>('/v1/vehicles', { registrationNumber: 'HTTP19', vehicleType: 'Van', owner: 'Diginext' })
    const path = `/v1/vehicles/${v.id}`
    async function move(revision: number, from: number | null, to: number | null, date: string | null, order = 1): Promise<VehicleHistory> {
      const response = await r.request(`${path}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: revision, fromProjectId: from, toProjectId: to,
        eventDate: date, eventOrder: order, odometerKm: '100', assignedBy: { kind: 'name', name: 'Responsible person' }, reason: date === null ? 'Legacy date unavailable' : '' })
      assert.equal(response.status, 200)
      return response.json()
    }
    const context = () => r.read<BillContextHistory>(`${path}/bill-context`)
    return { ...r, a, b, v, path, move, context }
  } catch (e) { await r.cleanup(); throw e }
}

test('bill context ambiguous dates require explicit valid stay selection and retain audited choices', { timeout: 90000 }, async () => {
  const f = await fixture()
  try {
    await f.move(0, null, f.a.id, '2025-01-01')
    const moved = await f.move(1, f.a.id, f.b.id, '2025-01-04')
    await f.create(`${f.path}/maintenance`, billInput({ maintenanceDate: '2025-01-04' }))
    const h = await f.context(), bill = h.bills[0]
    assert.equal(bill.status, 'AMBIGUOUS', 'same-day boundary must never silently choose a stay')
    assert.equal(bill.stayId, null)
    assert.equal(bill.candidates.length, 2)
    assert.deepEqual(h.projectTotals.map(p => p.total), ['0.00', '0.00'])
    const selectionPath = `${f.path}/bill-context/${bill.bill.id}/selections`
    const input = {
      requestId: randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 2, expectedContextRevision: 0,
      stayId: moved.stays[0].arrival.id, reason: 'Work confirmed at first project', entryActor: 'forged@example.com', entryTime: '1900-01-01'
    }
    const response = await f.request(selectionPath, 'POST', input)
    assert.equal(response.status, 201, 'staff must be able to save a valid explicit historical stay selection')
    const saved: BillContextHistory = await response.json()
    assert.equal(saved.bills[0].stayId, moved.stays[0].arrival.id)
    assert.equal(saved.bills[0].status, 'MATCHED')
    assert.deepEqual(saved.projectTotals.map(p => p.total), ['1250.00', '0.00'])
    assert.equal(saved.bills[0].events[0].entryActor, f.account.email, 'context audit actor must be independently verified')
    assert.ok(Date.parse(saved.bills[0].events[0].entryTime) > Date.now() - 60000, 'context Entry Time must come from persistence')
    assert.equal(saved.bills[0].events[0].reason, input.reason)
    const retry = await f.request(selectionPath, 'POST', input)
    assert.equal(retry.status, 201)
    assert.deepEqual(await retry.json(), saved, 'identical selection retry must preserve one immutable audit event')
    assert.equal((await f.request(selectionPath, 'POST', { ...input, reason: 'Changed same request' })).status, 409, 'selection request reuse with changed details must conflict')
    const change = { ...input, requestId: randomUUID(), expectedContextRevision: 1, stayId: moved.stays[1].arrival.id }
    assert.equal((await f.request(selectionPath, 'POST', { ...change, reason: '   ' })).status, 400, 'selection reason cannot be empty')
    for (const field of ['expectedContextRevision', 'expectedBillRevision', 'expectedMovementRevision'] as const) {
      assert.equal((await f.request(selectionPath, 'POST', { ...change, [field]: 99 })).status, 409, 'stale context invoice or movement revision must refuse selection')
    }
    const wrong = await f.create<Vehicle>('/v1/vehicles', { registrationNumber: 'WRONG19', vehicleType: 'Van', owner: 'Other' })
    const otherMove = await f.request(`/v1/vehicles/${wrong.id}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: f.a.id, eventDate: '2025-01-01', eventOrder: 1, odometerKm: '1', assignedBy: { kind: 'name', name: 'Other' }, reason: '' })
    assert.equal(otherMove.status, 200)
    const other: VehicleHistory = await otherMove.json()
    assert.equal((await f.request(selectionPath, 'POST', { ...change, stayId: other.stays[0].arrival.id })).status, 400, 'a real stay on another vehicle must be refused')
    assert.equal((await f.request(`/v1/vehicles/${wrong.id}/bill-context/${bill.bill.id}/selections`, 'POST', change)).status, 404, 'context cannot transfer invoice ownership')
    assert.equal((await f.read<BillContextHistory>(`/v1/vehicles/${wrong.id}/bill-context`)).bills.length, 0, 'another vehicle must not expose original bill through context')
    assert.deepEqual(await f.context(), saved, 'refused selections cannot change attribution or audit')
    const concurrent = await Promise.all([f.request(selectionPath, 'POST', change), f.request(selectionPath, 'POST', change)])
    assert.deepEqual(concurrent.map(r => r.status), [201, 201], 'concurrent identical selection retries count once')
    const second = await f.context()
    assert.equal(second.bills[0].events.length, 2, 'concurrent retries must append exactly one context version')
    assert.deepEqual(second.projectTotals.map(p => p.total), ['0.00', '1250.00'], 'explicit second matching stay must control context without duplication')
    const races = await Promise.all([0, 1].map(i => f.request(selectionPath, 'POST', { ...change, requestId: randomUUID(), expectedContextRevision: 2, stayId: moved.stays[i].arrival.id })))
    assert.deepEqual(races.map(r => r.status).sort(), [201, 409], 'distinct concurrent selections must not silently overwrite each other')
    const ownership = await f.read<import('../../src/shared/ipc').MaintenanceHistory>(`${f.path}/maintenance`)
    assert.equal(ownership.bills.length, 1)
    assert.equal(ownership.lifetimeTotal, '1250.00', 'context changes and audit history must count invoice once')
  } finally { await f.cleanup() }
})

test('bill context HTTP independently rejects missing forged and provider-rejected authority', { timeout: 90000 }, async () => {
  const f = await fixture()
  try {
    await f.move(0, null, f.a.id, '2025-01-01')
    await f.create(`${f.path}/maintenance`, billInput({ maintenanceDate: '2025-01-02' }))
    const h = await f.context(), bill = h.bills[0]
    const selection = { requestId: randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 1, expectedContextRevision: 0, stayId: h.stays[0].arrival.id, reason: 'Forged choice' }
    const [header, payload] = f.session.token.split('.')
    for (const authorization of ['', 'Bearer invalid', `Bearer ${header}.${payload}.forged`]) {
      assert.equal((await f.request(`${f.path}/bill-context`, 'GET', undefined, authorization)).status, 401, 'context history needs independently verified HTTP authority')
      assert.equal((await f.request(`${f.path}/bill-context/${bill.bill.id}/selections`, 'POST', selection, authorization)).status, 401, 'context selection needs independently verified HTTP authority')
    }
    assert.deepEqual(await f.context(), h, 'denied context operations cannot write audits or reveal private state')
    const { startTestService } = await import('../support/service')
    const rejected = await startTestService(f.database.db, { authKey: 'rejected-public-client-key' })
    try {
      for (const [path, method, body] of [[`${f.path}/bill-context`, 'GET', undefined], [`${f.path}/bill-context/${bill.bill.id}/selections`, 'POST', selection]] as const) {
        const response = await fetch(rejected.url + path, { method, headers: { Authorization: `Bearer ${f.session.token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
        assert.equal(response.status, 401, 'provider rejection must deny otherwise valid context token')
      }
    } finally { await rejected.cleanup() }
  } finally { await f.cleanup() }
})

test('bill context uses genuine interval boundaries unknown starts separate visits and effective invoice facts', { timeout: 90000 }, async () => {
  const f = await fixture()
  try {
    await f.move(0, null, f.a.id, null)
    await f.move(1, f.a.id, null, '2025-01-01', 1)
    await f.move(2, null, f.a.id, '2025-01-01', 2)
    await f.move(3, f.a.id, f.b.id, '2025-01-04', 1)
    await f.move(4, f.b.id, f.a.id, '2025-01-04', 2)
    await f.move(5, f.a.id, null, '2025-01-07', 1)
    for (const [date, amount] of [['2024-12-31', '1'], ['2025-01-01', '2'], ['2025-01-02', '1250'], ['2025-01-04', '4'], ['2025-01-05', '750'], ['2025-01-07', '0.01'], ['2025-01-08', '0.10']]) {
      await f.create(`${f.path}/maintenance`, billInput({ maintenanceDate: date, invoiceTotal: amount, description: `Work ${date}` }))
    }
    const h = await f.context()
    assert.deepEqual(h.stays.map(s => s.days), [null, 3, 0, 3], 'genuine unknown and zero-day stays must remain separate')
    assert.deepEqual(h.bills.map(b => b.status), ['UNKNOWN', 'UNKNOWN', 'MATCHED', 'AMBIGUOUS', 'MATCHED', 'MATCHED', 'UNMATCHED'], 'context dates must respect unknown start shared boundaries and genuine gaps')
    assert.equal(h.bills[1].candidates.length, 1, 'known arrival boundary may be selected explicitly despite unknown earlier stay')
    assert.deepEqual(h.bills[3].candidates.map(s => s.arrival.eventOrder), [2, 1, 2], 'same-day stays must retain genuine Event Order without inferred times')
    assert.deepEqual(h.stays.map(s => s.total), ['0.00', '1250.00', '0.00', '750.01'], 'stay totals must include departure date once and keep repeat visits separate')
    assert.deepEqual(h.projectTotals.map(p => p.total), ['2000.01', '0.00'], 'combined project total must sum all separate matching visits exactly')
    for (const index of [0, 6]) {
      assert.equal((await f.request(`${f.path}/bill-context/${h.bills[index].bill.id}/selections`, 'POST', { requestId: randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 6, expectedContextRevision: 0, stayId: h.stays[0].arrival.id, reason: 'Guess' })).status, 400, 'unknown or date-unmatched genuine stays cannot be selected')
    }
    const corrected = h.bills[2].bill
    await f.create(`${f.path}/maintenance/${corrected.id}/edits`, { ...billInput({ maintenanceDate: '2025-01-05', invoiceTotal: '0.02' }), expectedRevision: 0, reason: 'Correct invoice date and total' })
    const edited = await f.context()
    assert.equal(edited.bills[2].stayId, h.stays[3].arrival.id, 'unselected date context must derive from effective invoice facts')
    assert.equal(edited.bills[2].bill.original.invoiceTotal, '1250.00')
    assert.deepEqual(edited.stays.map(s => s.total), ['0.00', '0.00', '0.00', '750.03'])
    assert.equal((await f.read<import('../../src/shared/ipc').MaintenanceHistory>(`${f.path}/maintenance`)).lifetimeTotal, '757.13', 'effective invoice and each unresolved amount count once in vehicle lifetime total')
    await f.create(`${f.path}/maintenance`, billInput({ maintenanceDate: '2025-01-05', invoiceTotal: '9999999999999999.99' }))
    await f.create(`${f.path}/maintenance`, billInput({ maintenanceDate: '2025-01-05', invoiceTotal: '0.01' }))
    const precise = await f.context()
    assert.equal(precise.projectTotals[0].total, '10000000000000750.03', 'project context sums must preserve cents beyond safe integer range')
  } finally { await f.cleanup() }
})
