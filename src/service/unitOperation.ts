import { isDeepStrictEqual } from 'node:util'
import type { DatabaseAdapter } from '../main/db/adapter'
import { RequestError } from './request'

/** The receipt commits with the actual operation, including all nested repository work. */
export async function unitOperation<T>(db: DatabaseAdapter, operation: string, requestId: string, payload: unknown, execute: (tx: DatabaseAdapter) => Promise<T>, replay?: (tx: DatabaseAdapter, saved: T) => Promise<T>): Promise<T> {
  const canonicalPayload = JSON.parse(JSON.stringify(payload)) as unknown
  return db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [`unit-request:${requestId}`])
    const prior = await tx.queryOne('SELECT operation, request_payload, result FROM unit_operation_requests WHERE request_id = ?', [requestId])
    if (prior) {
      if (prior.operation !== operation || !isDeepStrictEqual(prior.request_payload, canonicalPayload)) throw new RequestError('Request ID already used with different operation details.', 409)
      return replay ? replay(tx, prior.result as T) : prior.result as T
    }
    // Serialize assignment-changing operations across project closeout selection.
    // Public history reads remain lock-free MVCC snapshots.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
    const result = await execute(tx)
    await tx.query('INSERT INTO unit_operation_requests (request_id, operation, request_payload, result) VALUES (?, ?, ?::jsonb, ?::jsonb)', [requestId, operation, JSON.stringify(canonicalPayload), JSON.stringify(result)])
    return result
  })
}
