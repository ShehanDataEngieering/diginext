import { createClient } from '@supabase/supabase-js'

export interface PrivateStorageConfig { url: string; key: string; fetch?: typeof globalThis.fetch }

/** Completion knowledge, never inferred from a rejected promise or an elapsed deadline. */
export class PrivateObjectUploadError extends Error {
  constructor(readonly completion: 'not-started' | 'rejected' | 'unconfirmed') {
    super('Object upload failed.')
  }
}

/** Server-only original-byte storage. Image and later document policies sit above this boundary. */
export function createPrivateObjectStore(config: PrivateStorageConfig, bucketName: string) {
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: config.fetch }
  })
  let ready = false
  async function privateBucket(): Promise<void> {
    if (ready) return
    const bucket = await client.storage.getBucket(bucketName)
    if (bucket.error) {
      if (bucket.error.status !== 404) throw new Error('Private object storage is unavailable.')
      const created = await client.storage.createBucket(bucketName, { public: false })
      if (created.error) throw new Error('Private object storage is unavailable.')
    } else if (bucket.data?.public !== false) throw new Error('Object storage must be confirmed private.')
    ready = true
  }
  return {
    async upload(reference: string, bytes: Buffer, contentType: string): Promise<void> {
      // Bucket setup cannot have submitted this object's bytes.
      try { await privateBucket() } catch { throw new PrivateObjectUploadError('not-started') }
      let result: Awaited<ReturnType<ReturnType<typeof client.storage.from>['upload']>>
      try { result = await client.storage.from(bucketName).upload(reference, bytes, { contentType, upsert: false }) }
      catch { throw new PrivateObjectUploadError('unconfirmed') }
      if (result.error) {
        // Authentication rejection is definitive. Network, parse, conflict and server
        // failures may follow an accepted write, so retain completion uncertainty.
        const rejected = result.error.name === 'StorageApiError' && (
          [401, 403].includes(result.error.status ?? 0) ||
          (result.error.status === 400 && result.error.statusCode === '403' && 'code' in result.error && result.error.code === 'AccessDenied')
        )
        throw new PrivateObjectUploadError(rejected ? 'rejected' : 'unconfirmed')
      }
    },
    async read(reference: string): Promise<Buffer | null> {
      await privateBucket()
      const { data, error } = await client.storage.from(bucketName).download(reference)
      if (error) {
        const missing = error.status === 404 || (error.status === 400 &&
          (error.statusCode === '404' || error.message === 'Object not found'))
        if (missing) return null
        throw new Error('Private object storage is unavailable.')
      }
      return Buffer.from(await data.arrayBuffer())
    },
    async remove(reference: string): Promise<void> {
      await privateBucket()
      const { error } = await client.storage.from(bucketName).remove([reference])
      if (error) throw new Error('Object cleanup failed.')
    }
  }
}
