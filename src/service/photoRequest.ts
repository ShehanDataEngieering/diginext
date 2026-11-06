import type { IncomingMessage } from 'node:http'
import { MAX_PHOTO_BYTES, PHOTO_MIME_BY_EXTENSION, type PhotoUploadInput, type PhotoLogEntryInput } from '../shared/ipc'
import { readJson, RequestError } from './request'

export function matchesImageFormat(bytes: Buffer, extension: string): boolean {
  switch (extension) {
    case '.png': return bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    case '.jpg':
    case '.jpeg': return bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    case '.gif': return bytes.length >= 10 && ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))
    case '.webp': return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    case '.bmp': return bytes.length >= 26 && bytes.toString('ascii', 0, 2) === 'BM'
    default: return false
  }
}

export async function readPhotoUpload(request: IncomingMessage): Promise<PhotoUploadInput> {
  const input = await readJson(request, 12 * 1024 * 1024)
  if (!input || typeof input !== 'object' || !('extension' in input) || typeof input.extension !== 'string' ||
      !Object.hasOwn(PHOTO_MIME_BY_EXTENSION, input.extension) || !('dataBase64' in input) || typeof input.dataBase64 !== 'string' ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(input.dataBase64)) throw new RequestError('Upload a JPG, PNG, GIF, WEBP, or BMP photo.')
  const bytes = Buffer.from(input.dataBase64, 'base64')
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) throw new RequestError('Choose a photo up to 8 MB.', 413)
  if (bytes.toString('base64') !== input.dataBase64) throw new RequestError('Photo content is invalid.')
  if (!matchesImageFormat(bytes, input.extension)) throw new RequestError('Unsupported image content. Choose a JPG, PNG, GIF, WEBP, or BMP photo.', 415)
  return { extension: input.extension, dataBase64: input.dataBase64 }
}

export async function readPhotoLogInput(request: IncomingMessage): Promise<PhotoLogEntryInput> {
  const input = await readJson(request)
  if (!input || typeof input !== 'object' || !('label' in input) || typeof input.label !== 'string' || !input.label.trim() ||
      !('photoEvidenceRef' in input) || typeof input.photoEvidenceRef !== 'string' || !input.photoEvidenceRef ||
      !('projectId' in input) || !validOptionalProject(input.projectId)) {
    throw new RequestError('A photo entry requires a label, managed photo and valid optional project.')
  }
  return { label: input.label, photoEvidenceRef: input.photoEvidenceRef, projectId: input.projectId }
}

export async function readPhotoProject(request: IncomingMessage): Promise<number | null> {
  const input = await readJson(request)
  if (!input || typeof input !== 'object' || !('projectId' in input) ||
      !validOptionalProject(input.projectId)) {
    throw new RequestError('Choose a valid project or remove the project tag.')
  }
  return input.projectId
}

export function decodePhotoReference(value: string): string {
  try { return decodeURIComponent(value) } catch { throw new RequestError('Invalid photo reference.') }
}

function validOptionalProject(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
}
