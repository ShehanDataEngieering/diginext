import { isDeepStrictEqual } from 'node:util'
import type { DatabaseAdapter } from '../main/db/adapter'
import { RequestError } from './request'

/** The receipt commits with the actual operation, including all nested repository work. */
export async function unitOperation<T, Prepared = void>(db: DatabaseAdapter, operation: string, requestId: string, payload: unknown,
  execute: (tx: DatabaseAdapter, prepared: Prepared) => Promise<T>,
  options: { prepare?: () => Promise<Prepared>; replay?: (tx: DatabaseAdapter, saved: T) => Promise<T> } = {}): Promise<T> {
  const canonicalPayload = JSON.parse(JSON.stringify(payload)) as unknown
  const receipt = async (adapter: DatabaseAdapter): Promise<{ result: T } | null> => {
    const prior = await adapter.queryOne('SELECT operation, request_payload, result FROM unit_operation_requests WHERE request_id = ?', [requestId])
    if (!prior) return null
    if (prior.operation !== operation || !isDeepStrictEqual(prior.request_payload, canonicalPayload)) throw new RequestError('Request ID already used with different operation details.', 409)
    return { result: prior.result as T }
  }
  const replay = (adapter: DatabaseAdapter, saved: { result: T }): Promise<T> => options.replay ? options.replay(adapter, saved.result) : Promise.resolve(saved.result)
  const completed = await receipt(db)
  if (completed) return replay(db, completed)
  // External account verification happens before any operation transaction or lock.
  let prepared: Prepared
  try { prepared = options.prepare ? await options.prepare() : undefined as Prepared }
  catch (error) {
    // A concurrent completion can still be replayed if the account disappears meanwhile.
    const completedDuringLookup = await receipt(db)
    if (completedDuringLookup) return replay(db, completedDuringLookup)
    throw error
  }
  return db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [`unit-request:${requestId}`])
    const prior = await receipt(tx)
    if (prior) return replay(tx, prior)
    // Serialize assignment-changing operations across project closeout selection.
    // Public history reads remain lock-free MVCC snapshots.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
    const result = await execute(tx, prepared)
    await tx.query('INSERT INTO unit_operation_requests (request_id, operation, request_payload, result) VALUES (?, ?, ?::jsonb, ?::jsonb)', [requestId, operation, JSON.stringify(canonicalPayload), JSON.stringify(result)])
    return result
  })
}
