import type { PhotoImportResult, PhotoLogEntry, PhotoLogEntryInput, PhotoUploadInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'
import type { WorkbookPhoto } from '../photos/photoBuffer'

export async function uploadPhoto(accessToken: string, input: PhotoUploadInput): Promise<PhotoImportResult> {
  const result = await requestInventory(accessToken, '/v1/photos', 'POST', input)
  if (!result || typeof result !== 'object' || !('reference' in result) || typeof result.reference !== 'string' ||
      !/^photo-\d+-(?:[a-f0-9]{8}|[a-f0-9]{32})\.(png|jpe?g|gif|webp|bmp)$/.test(result.reference)) {
    throw new Error('Inventory service did not confirm the photo upload. Try again.')
  }
  return { reference: result.reference }
}

export async function fetchPhoto(accessToken: string, reference: string): Promise<string | null> {
  const result = await requestInventory(accessToken, `/v1/photos/${encodeURIComponent(reference)}`)
  if (result === null) return null
  if (typeof result !== 'string' || !/^data:image\/(jpeg|png|gif|webp|bmp);base64,[A-Za-z0-9+/]+={0,2}$/.test(result)) {
    throw new Error('Inventory service returned an invalid photo. Try again.')
  }
  return result
}

export async function fetchPhotoBuffer(accessToken: string, reference: string): Promise<WorkbookPhoto | null> {
  const data = await fetchPhoto(accessToken, reference)
  if (!data) return null
  const comma = data.indexOf(',')
  // Preserve the existing ExcelJS format contract during the photo migration.
  const extension = data.startsWith('data:image/png;') ? 'png' : data.startsWith('data:image/gif;') ? 'gif' : 'jpeg'
  return { buffer: Buffer.from(data.slice(comma + 1), 'base64'), extension }
}

/** Metadata is already saved; retain the existing best-effort orphan cleanup semantics. */
export async function cleanupPhoto(accessToken: string, reference: string): Promise<void> {
  try {
    if (await requestInventory(accessToken, `/v1/photos/${encodeURIComponent(reference)}`, 'DELETE') !== null) {
      throw new Error('Inventory service did not confirm photo cleanup.')
    }
  } catch { /* A failed cleanup must not misreport a committed metadata save as failed. */ }
}

function readPhotoLogEntry(value: unknown): PhotoLogEntry {
  if (!value || typeof value !== 'object') throw new Error('Inventory service returned an invalid photo entry.')
  const entry = value as Record<string, unknown>
  if (typeof entry.id !== 'number' || !Number.isSafeInteger(entry.id) || typeof entry.label !== 'string' ||
      typeof entry.photoEvidenceRef !== 'string' || typeof entry.createdAt !== 'string' ||
      (entry.projectId !== null && (typeof entry.projectId !== 'number' || !Number.isSafeInteger(entry.projectId))) ||
      (entry.projectName !== null && typeof entry.projectName !== 'string')) throw new Error('Inventory service returned an invalid photo entry.')
  return { id: entry.id, label: entry.label, photoEvidenceRef: entry.photoEvidenceRef, createdAt: entry.createdAt,
    projectId: entry.projectId, projectName: entry.projectName }
}

export async function listPhotoLog(accessToken: string): Promise<PhotoLogEntry[]> {
  const entries = await requestInventory(accessToken, '/v1/photo-log')
  if (!Array.isArray(entries)) throw new Error('Inventory service returned an invalid photo log.')
  return entries.map(readPhotoLogEntry)
}

export async function createPhotoLogEntry(accessToken: string, input: PhotoLogEntryInput): Promise<PhotoLogEntry> {
  return readPhotoLogEntry(await requestInventory(accessToken, '/v1/photo-log', 'POST', input))
}

export async function setPhotoLogProject(accessToken: string, id: number, projectId: number | null): Promise<PhotoLogEntry> {
  return readPhotoLogEntry(await requestInventory(accessToken, `/v1/photo-log/${encodeURIComponent(String(id))}/project`, 'PATCH', { projectId }))
}

export async function deletePhotoLogEntry(accessToken: string, id: number): Promise<void> {
  if (await requestInventory(accessToken, `/v1/photo-log/${encodeURIComponent(String(id))}`, 'DELETE') !== null) {
    throw new Error('Inventory service did not confirm photo removal. Refresh and try again.')
  }
}
