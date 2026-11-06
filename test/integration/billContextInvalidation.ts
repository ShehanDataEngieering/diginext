import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { BillContextHistory, MaintenanceHistory, Vehicle, VehicleHistory } from '../../src/shared/ipc'
import { maintenanceFixture, billInput } from '../support/maintenance'

test('selected context invalidation is atomic audited and sticky until explicit reselection', { timeout: 90000 }, async () => {
  const f = await maintenanceFixture()
  try {
    const project = await f.create<{ id: number }>('/v1/projects', { name: 'History correction', location: null, updatedBy: null, lastUpdatedDate: null })
    const vehicle = await f.create<Vehicle>('/v1/vehicles', { registrationNumber: 'INVALID19', vehicleType: 'Van', owner: 'Diginext' })
    const path = `/v1/vehicles/${vehicle.id}`
    const moved = await f.request(`${path}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: project.id,
      eventDate: '2025-01-01', eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Responsible' }, reason: '' })
    assert.equal(moved.status, 200)
    const movement = (await moved.json() as VehicleHistory).movements[0]
    const bills = await f.create<MaintenanceHistory>(`${path}/maintenance`, billInput({ maintenanceDate: '2025-01-02' }))
    const selection = { requestId: randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 1, expectedContextRevision: 0, stayId: movement.id, reason: 'Invoice work verified at site' }
    const selected = await f.create<BillContextHistory>(`${path}/bill-context/${bills.bills[0].id}/selections`, selection)
    const correction = { requestId: randomUUID(), expectedRevision: 1, movementId: movement.id, replacement: { ...movement, eventDate: '2025-01-03' }, reason: 'Correct arrival from signed handover' }
    assert.equal((await f.request(`${path}/corrections`, 'POST', correction)).status, 200)
    const invalid = await f.read<BillContextHistory>(`${path}/bill-context`)
    assert.equal(invalid.bills[0].status, 'UNRESOLVED', 'invalidated selected context cannot remain resolved')
    assert.equal(invalid.bills[0].events.length, 2, 'movement invalidation must append an audited unresolved event in the same operation')
    assert.deepEqual(invalid.bills[0].events[0], selected.bills[0].events[0], 'old selection snapshot actor time and reason must remain readable')
    assert.match(invalid.bills[0].events[1].reason, /Correct arrival from signed handover/)
    assert.equal(invalid.bills[0].events[1].entryActor, f.account.email)
    assert.equal((await f.request(`${path}/corrections`, 'POST', { ...correction, requestId: randomUUID(), expectedRevision: 2, replacement: movement, reason: 'Restore original date' })).status, 200)
    const restored = await f.read<BillContextHistory>(`${path}/bill-context`)
    assert.equal(restored.bills[0].status, 'UNRESOLVED', 'restored matching dates must not silently reselect an invalidated context')
    const reselection = await f.create<BillContextHistory>(`${path}/bill-context/${bills.bills[0].id}/selections`, { ...selection, requestId: randomUUID(), expectedMovementRevision: 3, expectedContextRevision: 2, reason: 'Rechecked after correction' })
    assert.equal(reselection.bills[0].status, 'MATCHED')
    assert.equal(reselection.bills[0].events.length, 3)
    assert.equal((await f.read<MaintenanceHistory>(`${path}/maintenance`)).lifetimeTotal, '1250.00')
    // A real persistence failure during invalidation must roll back the triggering move.
    await f.database.db.exec("ALTER TABLE maintenance_bill_context_events ADD CONSTRAINT reject_unresolved CHECK (status <> 'UNRESOLVED') NOT VALID")
    const beforeMove = await f.read<VehicleHistory>(`${path}/history`)
    const voidInput = { requestId: randomUUID(), expectedRevision: 3, movementId: movement.id, replacement: null, reason: 'Remove erroneous arrival' }
    assert.equal((await f.request(`${path}/corrections`, 'POST', voidInput)).status, 503, 'failed context invalidation must refuse the triggering void')
    assert.deepEqual(await f.read(`${path}/history`), beforeMove, 'failed invalidation must roll back movement facts revision and correction audit')
    assert.deepEqual(await f.read(`${path}/bill-context`), reselection, 'failed invalidation must preserve the last complete selection')
    await f.database.db.exec('ALTER TABLE maintenance_bill_context_events DROP CONSTRAINT reject_unresolved')
    assert.equal((await f.request(`${path}/corrections`, 'POST', voidInput)).status, 200)
    const voided = await f.read<BillContextHistory>(`${path}/bill-context`)
    assert.equal(voided.bills[0].status, 'UNRESOLVED', 'voided selected stay must require explicit audited reselection')
    assert.equal(voided.bills[0].events.length, 4)
    assert.equal(voided.bills[0].candidates.length, 0)
    assert.deepEqual(voided.bills[0].events[3].stay, selected.bills[0].events[0].stay, 'void must retain full originally selected stay snapshot')
    assert.equal((await f.request(`${path}/corrections`, 'POST', voidInput)).status, 200)
    assert.deepEqual(await f.read(`${path}/bill-context`), voided, 'void replay cannot append duplicate invalidation events')
  } finally { await f.cleanup() }
})

test('bill date edits roll back failed invalidation and serialize with explicit reselection and movement correction', { timeout: 90000 }, async () => {
  const f = await maintenanceFixture()
  try {
    const a = await f.create<{ id: number }>('/v1/projects', { name: 'Edit A', location: null, updatedBy: null, lastUpdatedDate: null })
    const b = await f.create<{ id: number }>('/v1/projects', { name: 'Edit B', location: null, updatedBy: null, lastUpdatedDate: null })
    const v = await f.create<Vehicle>('/v1/vehicles', { registrationNumber: 'DATE19', vehicleType: 'Van', owner: 'Diginext' })
    const path = `/v1/vehicles/${v.id}`, contextPath = `${path}/bill-context`
    const move = (revision: number, from: number | null, to: number, date: string) => f.request(`${path}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: revision, fromProjectId: from, toProjectId: to, eventDate: date, eventOrder: 1, odometerKm: '1', assignedBy: { kind: 'name', name: 'Responsible' }, reason: '' })
    assert.equal((await move(0, null, a.id, '2025-01-01')).status, 200)
    assert.equal((await move(1, a.id, b.id, '2025-01-05')).status, 200)
    const original = await f.create<MaintenanceHistory>(`${path}/maintenance`, billInput({ maintenanceDate: '2025-01-02' }))
    const h = await f.read<BillContextHistory>(contextPath), billId = original.bills[0].id, selectionPath = `${contextPath}/${billId}/selections`
    const selection = { requestId: randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 2, expectedContextRevision: 0, stayId: h.stays[0].arrival.id, reason: 'Date checked at original site' }
    const selected = await f.create<BillContextHistory>(selectionPath, selection)
    const edit = { ...billInput({ maintenanceDate: '2025-01-06' }), expectedRevision: 0, reason: 'Invoice date correction' }
    await f.database.db.exec("ALTER TABLE maintenance_bill_context_events ADD CONSTRAINT reject_date_unresolved CHECK (status <> 'UNRESOLVED') NOT VALID")
    assert.equal((await f.request(`${path}/maintenance/${billId}/edits`, 'POST', edit)).status, 503, 'failed date invalidation must fail invoice edit')
    assert.deepEqual(await f.read(`${path}/maintenance`), original, 'failed date invalidation must roll back invoice facts totals and revision audit')
    assert.deepEqual(await f.read(contextPath), selected)
    await f.database.db.exec('ALTER TABLE maintenance_bill_context_events DROP CONSTRAINT reject_date_unresolved')
    await f.create(`${path}/maintenance/${billId}/edits`, edit)
    const invalid = await f.read<BillContextHistory>(contextPath)
    assert.equal(invalid.bills[0].status, 'UNRESOLVED', 'editing bill date cannot leave an invalid selected context')
    assert.equal(invalid.bills[0].events.length, 2)
    assert.match(invalid.bills[0].events[1].reason, /Invoice date correction/)
    const reselect = { ...selection, requestId: randomUUID(), expectedBillRevision: 1, expectedContextRevision: 2, stayId: h.stays[1].arrival.id, reason: 'Checked at new date' }
    await f.create(selectionPath, reselect)
    const race = await Promise.all([
      f.request(`${path}/maintenance/${billId}/edits`, 'POST', { ...edit, requestId: randomUUID(), expectedRevision: 1, maintenanceDate: '2025-01-02', reason: 'Corrected work date again' }),
      f.request(selectionPath, 'POST', { ...reselect, requestId: randomUUID(), expectedContextRevision: 3 })
    ])
    assert.equal(race[0].status, 201)
    assert.ok([201, 409].includes(race[1].status), 'concurrent date edit and selection must serialize or reject stale selection')
    const dated = await f.read<BillContextHistory>(contextPath)
    assert.equal(dated.bills[0].status, 'UNRESOLVED', 'date edit race must never leave a false matching context')
    assert.equal(dated.bills[0].bill.maintenanceDate, '2025-01-02')
    const movement = h.stays[0].arrival
    const movementRace = await Promise.all([
      f.request(`${path}/corrections`, 'POST', { requestId: randomUUID(), expectedRevision: 2, movementId: movement.id, replacement: { ...movement, eventDate: '2025-01-03' }, reason: 'Signed arrival correction' }),
      f.request(selectionPath, 'POST', { ...selection, requestId: randomUUID(), expectedBillRevision: 2, expectedContextRevision: dated.bills[0].revision })
    ])
    assert.equal(movementRace[0].status, 200)
    assert.ok([201, 409].includes(movementRace[1].status), 'movement correction and selection must serialize or reject stale movement revision')
    const final = await f.read<BillContextHistory>(contextPath)
    assert.equal(final.bills[0].status, 'UNRESOLVED', 'movement correction race must never leave a false matching context')
    assert.equal(final.bills[0].bill.vehicleId, v.id)
    assert.equal((await f.read<MaintenanceHistory>(`${path}/maintenance`)).lifetimeTotal, '1250.00')
  } finally { await f.cleanup() }
})
