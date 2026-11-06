import { isDeepStrictEqual } from 'node:util'
import { invalidateBillContexts } from './billContextOperations'
import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { MaintenanceBill, MaintenanceHistory, MaintenanceInput, MaintenanceFacts, MaintenanceEdit, MaintenanceEditInput } from '../shared/ipc'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'

function readInput(body: unknown): MaintenanceInput {
  const input = body as MaintenanceInput
  if (!input || typeof input !== 'object' || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) ||
      typeof input.maintenanceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.maintenanceDate) || input.maintenanceDate < '0001-01-01' ||
      !Number.isFinite(Date.parse(input.maintenanceDate)) || new Date(input.maintenanceDate).toISOString().slice(0, 10) !== input.maintenanceDate ||
      typeof input.description !== 'string' || !input.description.trim() || input.description.length > 10000 || input.currency !== 'SEK' ||
      typeof input.invoiceTotal !== 'string' || !/^\d{1,16}(\.\d{1,2})?$/.test(input.invoiceTotal) || !/[1-9]/.test(input.invoiceTotal)) {
    throw new RequestError('Enter a valid maintenance date, description and positive SEK invoice total with at most two decimal places.')
  }
  return { requestId: input.requestId, maintenanceDate: input.maintenanceDate, description: input.description.trim(), currency: input.currency, invoiceTotal: input.invoiceTotal }
}

const money = (minor: bigint): string => `${minor / 100n}.${String(minor % 100n).padStart(2, '0')}`
const minor = (amount: string): bigint => { const [whole, fraction = ''] = amount.split('.'); return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')) }

export async function history(db: DatabaseAdapter, vehicleId: number): Promise<MaintenanceHistory> {
  if (!await db.queryOne('SELECT id FROM vehicles WHERE id = ?', [vehicleId])) throw new RequestError('Vehicle not found.', 404)
  const rows = (await db.query('SELECT *, maintenance_date::text AS bill_date FROM maintenance_bills WHERE vehicle_id = ? ORDER BY id', [vehicleId])).rows
  const edits = (await db.query(`SELECT e.*, e.maintenance_date::text AS bill_date FROM maintenance_bill_edits e
    JOIN maintenance_bills b ON b.id = e.bill_id WHERE b.vehicle_id = ? ORDER BY e.revision`, [vehicleId])).rows
  const facts = (row: Record<string, unknown>): MaintenanceFacts & { entryActor: string; entryTime: string } => ({ maintenanceDate: String(row.bill_date),
    description: String(row.description), currency: 'SEK', invoiceTotal: String(row.invoice_total), entryActor: String(row.entry_actor), entryTime: new Date(String(row.entry_time)).toISOString() })
  const bills: MaintenanceBill[] = rows.map(row => {
    const changes: MaintenanceEdit[] = edits.filter(e => Number(e.bill_id) === Number(row.id)).map(e => ({ ...facts(e), revision: Number(e.revision), reason: String(e.reason) }))
    const original = facts(row)
    return { ...original, ...(changes.at(-1) ?? {}), id: Number(row.id), requestId: String(row.request_id), vehicleId: Number(row.vehicle_id), original,
      revision: changes.length, edits: changes }
  })
  const years = new Map<string, bigint>()
  let total = 0n
  for (const bill of bills) {
    total += minor(bill.invoiceTotal)
    const year = bill.maintenanceDate.slice(0, 4)
    years.set(year, (years.get(year) ?? 0n) + minor(bill.invoiceTotal))
  }
  return { vehicleId, bills, lifetimeTotal: money(total), years: [...years].sort(([a], [b]) => b.localeCompare(a)).map(([year, amount]) => ({ year, total: money(amount) })) }
}

export async function resolveMaintenanceOperation(request: IncomingMessage, now: () => number = Date.now): Promise<ServiceOperation | null> {
  const match = /^\/v1\/vehicles\/([1-9]\d*)\/maintenance(?:\/([1-9]\d*)\/edits)?$/.exec(request.url?.split('?')[0] ?? '')
  if (!match) return null
  const id = readQueryId(match[1])
  const billId = match[2] ? readQueryId(match[2]) : null
  if (request.method === 'GET' && billId === null) return { kind: 'maintenance.history', successStatus: 200, execute: db => history(db, id) }
  if (request.method !== 'POST') return null
  const body = await readJson(request)
  const input = readInput(body)
  if (billId !== null) {
    const edit = body as MaintenanceEditInput
    if (!Number.isSafeInteger(edit.expectedRevision) || edit.expectedRevision < 0 || typeof edit.reason !== 'string' || !edit.reason.trim() || edit.reason.length > 10000) throw new RequestError('Enter a correction reason and refresh the bill before editing.')
    const change = { ...input, reason: edit.reason.trim(), expectedRevision: edit.expectedRevision }
    return { kind: 'maintenance.edit', successStatus: 201, execute: async (db, actor) => db.transaction(async tx => {
      if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
      if (!await tx.queryOne('SELECT id FROM maintenance_bills WHERE id = ? AND vehicle_id = ?', [billId, id])) throw new RequestError('Bill not found on this vehicle.', 404)
      const prior = await tx.queryOne('SELECT request_payload FROM maintenance_bill_edits WHERE bill_id = ? AND request_id = ?', [billId, input.requestId])
      if (prior) {
        if (!isDeepStrictEqual(prior.request_payload, change)) throw new RequestError('Request ID already used with different bill details.', 409)
        return history(tx, id)
      }
      const current = (await history(tx, id)).bills.find(b => b.id === billId)!
      if (current.revision !== change.expectedRevision) throw new RequestError('Bill changed. Cancel and refresh maintenance before editing again.', 409)
      await tx.query(`INSERT INTO maintenance_bill_edits (bill_id, revision, request_id, request_payload, maintenance_date, description, currency, invoice_total, reason, entry_actor)
        VALUES (?, ?, ?, ?::jsonb, ?::date, ?, ?, ?::numeric, ?, ?)`, [billId, current.revision + 1, change.requestId, JSON.stringify(change), change.maintenanceDate, change.description, change.currency, change.invoiceTotal, change.reason, actor])
      await invalidateBillContexts(tx, id, actor, `Bill date correction: ${change.reason}`, now)
      return history(tx, id)
    }) }
  }
  return { kind: 'maintenance.create', successStatus: 201, execute: async (db, actor) => db.transaction(async tx => {
    if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
    const prior = await tx.queryOne('SELECT request_payload FROM maintenance_bills WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
    if (prior) {
      if (!isDeepStrictEqual(prior.request_payload, input)) throw new RequestError('Request ID already used with different bill details.', 409)
      return history(tx, id)
    }
    await tx.query(`INSERT INTO maintenance_bills (vehicle_id, request_id, request_payload, maintenance_date, description, currency, invoice_total, entry_actor)
      VALUES (?, ?, ?::jsonb, ?::date, ?, ?, ?::numeric, ?)`, [id, input.requestId, JSON.stringify(input), input.maintenanceDate, input.description, input.currency, input.invoiceTotal, actor])
    return history(tx, id)
  }) }
}
