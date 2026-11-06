import { createClient } from '@supabase/supabase-js'
declare const __PHONE_AUTH__: { url: string; key: string }
// Independent real public-provider client in a second tab. Its actual refresh
// broadcasts the SDK's TOKEN_REFRESHED event; application handlers stay intact.
const client = createClient(__PHONE_AUTH__.url, __PHONE_AUTH__.key, { auth: { detectSessionInUrl: false } })
const button = document.createElement('button'), status = document.createElement('p')
button.disabled = true; button.textContent = 'Refresh real session'; status.setAttribute('role', 'status')
button.onclick = async () => { const { error } = await client.auth.refreshSession(); status.textContent = error ? 'Refresh failed' : 'Real session refreshed' }
document.body.append(button, status)
void client.auth.getSession().then(({ data, error }) => { status.textContent = !error && data.session ? 'Auth control ready' : 'Auth control unavailable'; button.disabled = false })
