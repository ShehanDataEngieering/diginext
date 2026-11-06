import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { BillContextHistory, MaintenanceHistory, Vehicle, VehicleHistory, BillOriginalContent } from '../../src/shared/ipc'
import { maintenanceFixture, billInput } from '../support/maintenance'
import { originalPdf } from '../support/billOriginals'

test('bill context composition retains exact owned original bytes through selections correction and invoice date edit', { timeout: 120000 }, async () => {
  const f = await maintenanceFixture()
  try {
    const a = await f.create<{ id: number }>('/v1/projects', { name: 'Original context A', location: null, updatedBy: null, lastUpdatedDate: null })
    const b = await f.create<{ id: number }>('/v1/projects', { name: 'Original context B', location: null, updatedBy: null, lastUpdatedDate: null })
    const v = await f.create<Vehicle>('/v1/vehicles', { registrationNumber: 'ORIGINAL-CONTEXT19', vehicleType: 'Van', owner: 'Diginext' })
    const path = `/v1/vehicles/${v.id}`
    const move = (revision: number, from: number | null, to: number, date: string) => f.request(`${path}/movements`, 'POST', { requestId: randomUUID(), expectedRevision: revision, fromProjectId: from, toProjectId: to, eventDate: date, eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Responsible' }, reason: '' })
    assert.equal((await move(0, null, a.id, '2025-01-01')).status, 200)
    const moved = await move(1, a.id, b.id, '2025-01-04'); assert.equal(moved.status, 200)
    const movement = (await moved.json() as VehicleHistory).movements[1]
    const bill = (await f.create<MaintenanceHistory>(`${path}/maintenance`, billInput({ maintenanceDate: '2025-01-04' }))).bills[0]
    const originalPath = `${path}/maintenance/${bill.id}/original`
    await f.create(originalPath, { extension: '.pdf', dataBase64: originalPdf.toString('base64') })
    const original = await f.read<BillOriginalContent>(originalPath)
    assert.equal(original.dataBase64, originalPdf.toString('base64'))
    const h = await f.read<BillContextHistory>(`${path}/bill-context`)
    const select = (stayId: number, revision: number, movementRevision = 2, billRevision = 0) => f.create<BillContextHistory>(`${path}/bill-context/${bill.id}/selections`, { requestId: randomUUID(), expectedBillRevision: billRevision, expectedMovementRevision: movementRevision, expectedContextRevision: revision, stayId, reason: 'Confirmed work location' })
    await select(h.stays[0].arrival.id, 0)
    await select(h.stays[1].arrival.id, 1)
    assert.equal((await f.request(`${path}/corrections`, 'POST', { requestId: randomUUID(), expectedRevision: 2, movementId: movement.id, replacement: { ...movement, eventDate: '2025-01-05' }, reason: 'Correct actual arrival' })).status, 200)
    assert.equal((await f.read<BillContextHistory>(`${path}/bill-context`)).bills[0].status, 'UNRESOLVED')
    await f.create(`${path}/maintenance/${bill.id}/edits`, { ...billInput({ maintenanceDate: '2025-01-06' }), expectedRevision: 0, reason: 'Invoice work date checked' })
    await select(h.stays[1].arrival.id, 3, 3, 1)
    assert.deepEqual(await f.read(originalPath), original, 'context changes cannot rehome rewrite or replace original attachment bytes and audit')
    const final = await f.read<MaintenanceHistory>(`${path}/maintenance`)
    assert.equal(final.bills.length, 1); assert.equal(final.lifetimeTotal, '1250.00')
    assert.equal(final.bills[0].requestId, bill.requestId, 'original binds to exact accepted invoice request after context edits')
    const other = await f.create<Vehicle>('/v1/vehicles', { registrationNumber: 'UNRELATED19', vehicleType: 'Van', owner: 'Other' })
    assert.equal((await f.request(`/v1/vehicles/${other.id}/maintenance/${bill.id}/original`)).status, 404, 'project context cannot transfer original ownership')
  } finally { await f.cleanup() }
})
