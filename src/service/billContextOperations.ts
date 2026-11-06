import type { IncomingMessage } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { BillContextEvent, BillContextHistory, BillContextSelectionInput, MaintenanceBill } from '../shared/ipc'
import { history } from './maintenanceOperations'
import { vehicleHistory } from './vehicleStayOperations'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'

function total(bills: MaintenanceBill[]): string {
  const cents = bills.reduce((sum, bill) => {
    const [whole, fraction] = bill.invoiceTotal.split('.')
    return sum + BigInt(whole) * 100n + BigInt(fraction)
  }, 0n)
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
}

async function contextHistory(db: DatabaseAdapter, id: number, now: () => number): Promise<BillContextHistory> {
  const vehicle = await vehicleHistory(db, id, now)
  const maintenance = await history(db, id)
  const rows = (await db.query(`SELECT e.* FROM maintenance_bill_context_events e
    JOIN maintenance_bills b ON b.id = e.bill_id WHERE b.vehicle_id = ? ORDER BY e.revision`, [id])).rows
  const bills: BillContextHistory['bills'] = maintenance.bills.map(bill => {
    const events: BillContextEvent[] = rows.filter(row => Number(row.bill_id) === bill.id).map(row => ({
      revision: Number(row.revision), status: row.status as BillContextEvent['status'], stay: row.stay_snapshot as BillContextEvent['stay'],
      billRevision: Number(row.bill_revision), movementRevision: Number(row.movement_revision), reason: String(row.reason),
      entryActor: String(row.entry_actor), entryTime: new Date(String(row.entry_time)).toISOString()
    }))
    const candidates = vehicle.stays.filter(stay => stay.arrival.eventDate !== null && stay.arrival.eventDate <= bill.maintenanceDate && bill.maintenanceDate <= (stay.departure?.eventDate ?? vehicle.today))
    const unknown = vehicle.stays.some(stay => stay.arrival.eventDate === null && bill.maintenanceDate <= (stay.departure?.eventDate ?? vehicle.today))
    const matched = candidates.length === 1 && !unknown
    const selected = events.at(-1)
    const valid = selected?.status === 'SELECTED' && candidates.some(stay => stay.arrival.id === selected.stay.arrival.id && stay.projectId === selected.stay.projectId)
    return { bill, candidates, events, revision: events.length,
      status: selected ? valid ? 'MATCHED' : 'UNRESOLVED' : matched ? 'MATCHED' : unknown ? 'UNKNOWN' : candidates.length > 1 ? 'AMBIGUOUS' : 'UNMATCHED',
      stayId: selected ? valid ? selected.stay.arrival.id : null : matched ? candidates[0].arrival.id : null }
  })
  const stays = vehicle.stays.map(stay => {
    const relevant = bills.filter(b => b.stayId === stay.arrival.id).map(b => b.bill)
    return { ...stay, bills: relevant, total: total(relevant) }
  })
  const projectTotals = vehicle.totals.map(project => ({ projectId: project.projectId, projectName: project.projectName,
    total: total(stays.filter(stay => stay.projectId === project.projectId).flatMap(stay => stay.bills)) }))
  return { vehicleId: id, movementRevision: vehicle.revision, bills, stays, projectTotals }
}

/** Caller holds the vehicle write lock; invalidation and its triggering change commit together. */
export async function invalidateBillContexts(db: DatabaseAdapter, id: number, actor: string, reason: string, now: () => number): Promise<void> {
  const current = await contextHistory(db, id, now)
  for (const context of current.bills) {
    const prior = context.events.at(-1)
    if (prior?.status !== 'SELECTED' || context.status !== 'UNRESOLVED') continue
    await db.query(`INSERT INTO maintenance_bill_context_events (bill_id, revision, status, stay_snapshot, bill_revision, movement_revision, reason, entry_actor)
      VALUES (?, ?, 'UNRESOLVED', ?::jsonb, ?, ?, ?, ?)`, [context.bill.id, context.revision + 1, JSON.stringify(prior.stay), context.bill.revision, current.movementRevision, reason, actor])
  }
}

export async function resolveBillContextOperation(request: IncomingMessage, now: () => number = Date.now): Promise<ServiceOperation | null> {
  const match = /^\/v1\/vehicles\/([1-9]\d*)\/bill-context(?:\/([1-9]\d*)\/selections)?$/.exec(request.url?.split('?')[0] ?? '')
  if (!match) return null
  const id = readQueryId(match[1])
  if (request.method === 'GET' && !match[2]) return { kind: 'billContext.history', successStatus: 200, execute: db => db.transaction(async tx => {
    await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR SHARE', [id])
    return contextHistory(tx, id, now)
  }) }
  if (request.method !== 'POST' || !match[2]) return null
  const billId = readQueryId(match[2]), body = await readJson(request) as BillContextSelectionInput
  if (!body || typeof body.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(body.requestId) ||
      ![body.expectedBillRevision, body.expectedMovementRevision, body.expectedContextRevision].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isSafeInteger(body.stayId) || body.stayId < 1 || typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 10000) throw new RequestError('Choose a matching stay, refresh current revisions and enter a selection reason.')
  const input: BillContextSelectionInput = { requestId: body.requestId, expectedBillRevision: body.expectedBillRevision, expectedMovementRevision: body.expectedMovementRevision,
    expectedContextRevision: body.expectedContextRevision, stayId: body.stayId, reason: body.reason.trim() }
  return { kind: 'billContext.select', successStatus: 201, execute: (db, actor) => db.transaction(async tx => {
    if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
    if (!await tx.queryOne('SELECT id FROM maintenance_bills WHERE id = ? AND vehicle_id = ?', [billId, id])) throw new RequestError('Bill not found on this vehicle.', 404)
    const prior = await tx.queryOne('SELECT request_payload FROM maintenance_bill_context_events WHERE bill_id = ? AND request_id = ?', [billId, input.requestId])
    if (prior) {
      if (!isDeepStrictEqual(prior.request_payload, input)) throw new RequestError('Request ID already used with a different context selection.', 409)
      return contextHistory(tx, id, now)
    }
    const current = await contextHistory(tx, id, now), bill = current.bills.find(b => b.bill.id === billId)!
    if (input.expectedBillRevision !== bill.bill.revision || input.expectedMovementRevision !== current.movementRevision || input.expectedContextRevision !== bill.revision) throw new RequestError('Bill or vehicle history changed. Cancel and refresh bill context before selecting again.', 409)
    const stay = bill.candidates.find(stay => stay.arrival.id === input.stayId)
    if (!stay) throw new RequestError('Choose a valid matching historical stay for this vehicle and maintenance date.')
    await tx.query(`INSERT INTO maintenance_bill_context_events (bill_id, revision, status, stay_snapshot, bill_revision, movement_revision, reason, entry_actor, request_id, request_payload)
      VALUES (?, ?, 'SELECTED', ?::jsonb, ?, ?, ?, ?, ?, ?::jsonb)`, [billId, bill.revision + 1, JSON.stringify(stay), bill.bill.revision, current.movementRevision, input.reason, actor, input.requestId, JSON.stringify(input)])
    return contextHistory(tx, id, now)
  }) }
}
