import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

console.log('[supabaseClient] URL:', supabaseUrl ? 'set' : 'MISSING')
console.log('[supabaseClient] Anon key:', supabaseAnonKey ? 'set' : 'MISSING')

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.development.local for development or .env.production.local for production.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

/** Revoke local desktop authority before attempting the provider logout. */
export async function signOut() {
  await window.api.auth.clearSession()
  return supabase.auth.signOut()
}
