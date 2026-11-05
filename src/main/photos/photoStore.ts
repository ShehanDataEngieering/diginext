import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { MAX_PHOTO_BYTES, PHOTO_MIME_BY_EXTENSION, type PhotoUploadInput } from '../../shared/ipc'

/** Read a selected/dropped local file in main; send only image content onward. */
export function readPhotoUpload(sourcePath: string): PhotoUploadInput {
  const extension = extname(sourcePath).toLowerCase()
  if (!Object.hasOwn(PHOTO_MIME_BY_EXTENSION, extension)) throw new Error('Unsupported image type — use JPG, PNG, GIF, WEBP, or BMP.')
  const file = statSync(sourcePath)
  if (!file.isFile() || file.size === 0 || file.size > MAX_PHOTO_BYTES) throw new Error('Choose a photo up to 8 MB.')
  const bytes = readFileSync(sourcePath)
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error('Choose a photo up to 8 MB.')
  return { extension, dataBase64: bytes.toString('base64') }
}
