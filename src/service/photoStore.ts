import { randomBytes } from 'node:crypto'
import { basename, extname } from 'node:path'
import { PHOTO_MIME_BY_EXTENSION, type PhotoUploadInput } from '../shared/ipc'
import { createPrivateObjectStore, type PrivateStorageConfig } from './privateObjects'

export type PhotoStorageConfig = PrivateStorageConfig

function photoMimeType(reference: string): string | null {
  const extension = extname(reference).toLowerCase()
  if (reference.startsWith('bill-original-') || !reference || reference !== basename(reference) || /[\\\u0000-\u001f]/.test(reference) || !Object.hasOwn(PHOTO_MIME_BY_EXTENSION, extension)) return null
  return PHOTO_MIME_BY_EXTENSION[extension]
}

/** Image policy over private original-byte objects; no Electron or client filesystem access. */
export function createPhotoStore(config: PhotoStorageConfig) {
  const objects = createPrivateObjectStore(config, 'photos')
  return {
    async upload(input: PhotoUploadInput): Promise<{ reference: string }> {
      const reference = `photo-${Date.now()}-${randomBytes(16).toString('hex')}${input.extension}`
      await objects.upload(reference, Buffer.from(input.dataBase64, 'base64'), PHOTO_MIME_BY_EXTENSION[input.extension])
      return { reference }
    },
    async read(reference: string): Promise<string | null> {
      const mime = photoMimeType(reference)
      if (!mime) return null
      const bytes = await objects.read(reference)
      return bytes ? `data:${mime};base64,${bytes.toString('base64')}` : null
    },
    async remove(reference: string): Promise<void> {
      if (photoMimeType(reference)) await objects.remove(reference)
    }
  }
}

export type PhotoStore = ReturnType<typeof createPhotoStore>
