import { request, ServiceFailure } from './api'

export async function uploadPhoto(file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw new ServiceFailure(413, 'Choose photos up to 8 MB each. Refresh to change files.')
  const extension = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/bmp': '.bmp' } as Record<string, string>)[file.type]
  if (!extension) throw new ServiceFailure(415, 'Choose JPG, PNG, GIF, WEBP or BMP photos. Refresh to change files.')
  let binary = ''; for (const byte of new Uint8Array(await file.arrayBuffer())) binary += String.fromCharCode(byte)
  const saved = await request<{ reference: string }>('photos', 'POST', { extension, dataBase64: btoa(binary) })
  if (!saved.reference) throw new ServiceFailure(0, 'Photo save is unconfirmed. Retry online.')
  return saved.reference
}
