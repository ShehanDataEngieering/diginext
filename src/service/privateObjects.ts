import { createClient } from '@supabase/supabase-js'

export interface PrivateStorageConfig { url: string; key: string; fetch?: typeof globalThis.fetch }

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
      await privateBucket()
      const { error } = await client.storage.from(bucketName).upload(reference, bytes, { contentType, upsert: false })
      if (error) throw new Error('Object upload failed.')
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
