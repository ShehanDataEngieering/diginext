import { createClient } from '@supabase/supabase-js'
import { loadTestEnvironment } from './environment'

/** Remove one caller-owned object; the Storage batch API also accepts an already removed key. */
export async function removeTestPhoto(reference: string): Promise<void> {
  const values = loadTestEnvironment()
  if (!/^(?:photo-\d+-(?:[a-f0-9]{8}|[a-f0-9]{32})\.(png|jpe?g|gif|webp|bmp)|bill-original-[a-f0-9-]+\.(pdf|png|jpe?g|gif|webp|bmp))$/.test(reference)) throw new Error('Unrecognized owned test photo.')
  const client = createClient(values.SUPABASE_URL, values.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  })
  const { error } = await client.storage.from('photos').remove([reference])
  if (error) throw new Error('Owned photo cleanup was not acknowledged; its recovery manifest remains.')
}
