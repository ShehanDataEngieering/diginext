import { open } from 'node:fs/promises'
import { extname } from 'node:path'
import { createHash } from 'node:crypto'
import { BILL_ORIGINAL_MIME, MAX_PHOTO_BYTES, type BillOriginal, type BillOriginalContent } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'
const path = (v: number, b: number): string => `/v1/vehicles/${encodeURIComponent(v)}/maintenance/${encodeURIComponent(b)}/original`
function readOriginal(value: unknown): BillOriginal {
  const o = value as BillOriginal
  if (!o || !Object.hasOwn(BILL_ORIGINAL_MIME, o.extension) || !/^[a-f0-9]{64}$/.test(o.sha256) || !Number.isSafeInteger(o.byteLength) || o.byteLength < 1 || o.byteLength > MAX_PHOTO_BYTES || typeof o.entryActor !== 'string' || typeof o.entryTime !== 'string') throw new Error('Service did not confirm the original bill. Refresh and try again.')
  return o
}
export async function uploadBillOriginal(token: string, v: number, b: number, sourcePath: string): Promise<BillOriginal> {
  if (typeof sourcePath !== 'string') throw new Error('Choose a local original bill.')
  const extension = extname(sourcePath).toLowerCase()
  if (!Object.hasOwn(BILL_ORIGINAL_MIME, extension)) throw new Error('Choose an original PDF, JPG, PNG, GIF, WEBP or BMP bill.')
  const file = await open(sourcePath, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_PHOTO_BYTES) throw new Error('Choose an original bill up to 8 MB.')
    // Bound reads even if the selected file grows while open.
    const bytes = Buffer.alloc(MAX_PHOTO_BYTES + 1)
    let length = 0
    while (length < bytes.length) { const r = await file.read(bytes, length, bytes.length - length, null); if (!r.bytesRead) break; length += r.bytesRead }
    if (length > MAX_PHOTO_BYTES || length === 0) throw new Error('Choose an original bill up to 8 MB.')
    const selected = bytes.subarray(0, length)
    const result = readOriginal(await requestInventory(token, path(v, b), 'POST', { extension, dataBase64: selected.toString('base64') }))
    if (result.sha256 !== createHash('sha256').update(selected).digest('hex') || result.byteLength !== length || result.extension !== extension) throw new Error('Service did not confirm the selected original bill.')
    return result
  } finally { await file.close() }
}
export async function readBillOriginal(token: string, v: number, b: number): Promise<BillOriginalContent | null> {
  const value = await requestInventory(token, path(v, b))
  if (value === null) return null
  const o = readOriginal(value) as BillOriginalContent
  if (typeof o.dataBase64 !== 'string') throw new Error('Original bill could not be read intact.')
  const bytes = Buffer.from(o.dataBase64, 'base64')
  if (bytes.toString('base64') !== o.dataBase64 || bytes.length !== o.byteLength || createHash('sha256').update(bytes).digest('hex') !== o.sha256) throw new Error('Original bill could not be read intact.')
  return o
}
