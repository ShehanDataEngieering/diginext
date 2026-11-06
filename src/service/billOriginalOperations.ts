import { createHash, randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import { BILL_ORIGINAL_MIME, MAX_PHOTO_BYTES, type BillOriginal } from '../shared/ipc'
import { createPrivateObjectStore, PrivateObjectUploadError, type PrivateStorageConfig } from './privateObjects'
import { matchesImageFormat } from './photoRequest'
import { readJson, readQueryId, RequestError } from './request'
import type { ServiceOperation } from './operation'

const digest = (b: Buffer): string => createHash('sha256').update(b).digest('hex')
function original(row: Record<string, unknown>): BillOriginal {
  return { extension: String(row.extension), sha256: String(row.sha256), byteLength: Number(row.byte_length), entryActor: String(row.entry_actor), entryTime: new Date(String(row.entry_time)).toISOString() }
}
export async function resolveBillOriginalOperation(request: IncomingMessage, config?: PrivateStorageConfig): Promise<ServiceOperation | null> {
  const match = /^\/v1\/vehicles\/([1-9]\d*)\/maintenance\/([1-9]\d*)\/original$/.exec(request.url?.split('?')[0] ?? '')
  if (!match || !['GET', 'POST'].includes(request.method ?? '')) return null
  const vehicleId = readQueryId(match[1]), billId = readQueryId(match[2])
  const objects = () => { if (!config) throw new Error('Original storage unavailable.'); return createPrivateObjectStore(config, 'photos') }
  const ownsBill = async (db: DatabaseAdapter) => {
    if (!await db.queryOne('SELECT id FROM maintenance_bills WHERE id = ? AND vehicle_id = ?', [billId, vehicleId])) throw new RequestError('Bill not found on this vehicle.', 404)
  }
  if (request.method === 'GET') return { kind: 'bill-original.read', successStatus: 200, execute: async db => {
    await ownsBill(db)
    const row = await db.queryOne('SELECT * FROM bill_originals WHERE bill_id = ?', [billId])
    if (!row) return null
    const bytes = await objects().read(String(row.reference))
    if (!bytes || bytes.length !== Number(row.byte_length) || digest(bytes) !== row.sha256) throw new RequestError('Original bill could not be read intact. Try again or contact support.', 409)
    return { ...original(row), dataBase64: bytes.toString('base64') }
  } }
  const input = await readJson(request, 12 * 1024 * 1024) as Record<string, unknown>
  if (!input || typeof input.extension !== 'string' || !Object.hasOwn(BILL_ORIGINAL_MIME, input.extension) ||
      Object.keys(input).some(k => !['extension', 'dataBase64'].includes(k)) || typeof input.dataBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.dataBase64)) throw new RequestError('Choose an original PDF, JPG, PNG, GIF, WEBP or BMP bill.', 415)
  const bytes = Buffer.from(input.dataBase64, 'base64'), extension = input.extension
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) throw new RequestError('Choose an original bill up to 8 MB.', 413)
  if (bytes.toString('base64') !== input.dataBase64 || !(extension === '.pdf' ? bytes.subarray(0, 5).toString('ascii') === '%PDF-' : matchesImageFormat(bytes, extension))) throw new RequestError('Original bill content does not match its supported file type.', 415)
  const sha256 = digest(bytes)
  return { kind: 'bill-original.upload', successStatus: 201, execute: async (db, actor) => {
    await ownsBill(db)
    const store = objects()
    // Durable intent precedes provider effects. A crash or failed cleanup keeps an exact owned key.
    const reference = `bill-original-${randomUUID()}${extension}`
    await db.query('INSERT INTO bill_original_cleanup (reference, bill_id) VALUES (?, ?)', [reference, billId])
    async function cleanup(key: string): Promise<void> {
      const removable = await db.transaction(async tx => {
        const intent = await tx.queryOne('SELECT bill_id, ready_at FROM bill_original_cleanup WHERE reference = ? FOR UPDATE', [key])
        if (!intent || intent.ready_at === null) return false
        // Wait for any ambiguous metadata commit on this bill before deciding ownership.
        await tx.query('SELECT id FROM maintenance_bills WHERE id = ? FOR UPDATE', [intent.bill_id])
        if (await tx.queryOne('SELECT bill_id FROM bill_originals WHERE reference = ?', [key])) {
          await tx.query('DELETE FROM bill_original_cleanup WHERE reference = ?', [key])
          return false
        }
        return true
      })
      if (removable) {
        await store.remove(key)
        await db.query('DELETE FROM bill_original_cleanup WHERE reference = ?', [key])
      }
    }
    function requireSame(prior: Record<string, unknown>): void {
      if (prior.sha256 !== sha256 || prior.extension !== extension) throw new RequestError('This bill already has an immutable original. It cannot be replaced.', 409)
    }
    async function confirm(row: Record<string, unknown>): Promise<BillOriginal> {
      const retained = await store.read(String(row.reference))
      if (!retained || retained.length !== Number(row.byte_length) || digest(retained) !== sha256) throw new RequestError('The recorded original cannot be read intact. Try again or contact support.', 409)
      return original(row)
    }
    // No upload has been submitted yet. Once submitted, only positive completion
    // knowledge (or a definitive no-write rejection) can authorize cleanup.
    let completionKnown = true
    try {
      const existing = await db.queryOne('SELECT * FROM bill_originals WHERE bill_id = ?', [billId])
      if (existing) { requireSame(existing); return await confirm(existing) }
      completionKnown = false
      try { await store.upload(reference, bytes, BILL_ORIGINAL_MIME[extension]); completionKnown = true }
      catch (error) {
        if (error instanceof PrivateObjectUploadError && error.completion !== 'unconfirmed') completionKnown = true
        throw error
      }
      const saved = await db.transaction(async tx => {
        await tx.query('SELECT id FROM maintenance_bills WHERE id = ? FOR UPDATE', [billId])
        const prior = await tx.queryOne('SELECT * FROM bill_originals WHERE bill_id = ?', [billId])
        if (prior) { requireSame(prior); return prior }
        return (await tx.queryOne(`INSERT INTO bill_originals (bill_id, reference, extension, sha256, byte_length, entry_actor)
          VALUES (?, ?, ?, ?, ?, ?) RETURNING *`, [billId, reference, extension, sha256, bytes.length, actor]))!
      })
      return await confirm(saved)
    } finally {
      // Never delete an attached object, even after an ambiguous commit acknowledgement.
      // Promise settlement does not prove remote completion: an upload can land
      // after its response connection fails. Keep that exact intent unconfirmed.
      // At most this confirmed key plus three old intents; age never proves completion.
      if (completionKnown) {
        try {
          await db.query('UPDATE bill_original_cleanup SET ready_at = CURRENT_TIMESTAMP WHERE reference = ?', [reference])
          await cleanup(reference)
        } catch { /* unconfirmed completion/cleanup keeps its exact private recovery intent */ }
      }
      try {
        const stale = await db.query("SELECT reference FROM bill_original_cleanup WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '1 hour' ORDER BY id LIMIT 3")
        for (const row of stale.rows) { try { await cleanup(String(row.reference)) } catch { /* retain intent */ } }
      } catch { /* cleanup cannot turn a committed attachment into a failed save */ }
    }
  } }
}
