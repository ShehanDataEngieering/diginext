import type { ReminderAuthorityConfig } from '../../src/service/reminderAuthority'
import type { ProviderPrincipal } from '../../src/shared/ipc'
import type { DatabaseAdapter } from '../../src/main/db/adapter'
import { createInventoryServer } from '../../src/service/server'
import { loadTestEnvironment } from './environment'
import { recordFixture } from './fixtures'
import { removeTestPhoto } from './photo'

/** Real application HTTP server, scoped to the caller's owned disposable database. */
export async function startTestService(db: DatabaseAdapter, options: { reminders?: ReminderAuthorityConfig; kitAuthority?: ProviderPrincipal; now?: () => number; authKey?: string; accountsFetch?: typeof globalThis.fetch; storageFetch?: typeof globalThis.fetch } = {}) {
  const values = loadTestEnvironment()
  const storageOrigin = new URL(values.SUPABASE_URL).origin
  const ownedPhotos = new Map<string, ReturnType<typeof recordFixture>>()
  const storageFetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    // Observe the real provider request. Register the unique intended key before
    // sending bytes, so interrupted UI saves still have explicit recovery records.
    const match = /^\/storage\/v1\/object\/photos\/((?:photo-\d+-[a-f0-9]{32}\.(?:png|jpe?g|gif|webp|bmp)|bill-original-[a-f0-9-]+\.(?:pdf|png|jpe?g|gif|webp|bmp)))$/.exec(url.pathname)
    const reference = url.origin === storageOrigin && init?.method === 'POST' ? match?.[1] : undefined
    if (reference && !ownedPhotos.has(reference)) {
      ownedPhotos.set(reference, recordFixture({ kind: 'photo', id: reference, projectRef: values.DIGINEXT_TEST_PROJECT_REF }))
    }
    const response = await (options.storageFetch ?? globalThis.fetch)(input, init)
    if (reference && response.status === 409) {
      // An explicit collision is not an object created by this run.
      ownedPhotos.get(reference)?.forget()
      ownedPhotos.delete(reference)
    }
    return response
  }
  const server = createInventoryServer({ db, kitAuthority: options.kitAuthority, reminders: options.reminders, now: options.now, auth: { url: values.SUPABASE_URL, key: options.authKey ?? values.VITE_SUPABASE_ANON_KEY },
    accounts: { url: values.SUPABASE_URL, key: values.SUPABASE_SERVICE_ROLE_KEY, fetch: options.accountsFetch },
    storage: { url: values.SUPABASE_URL, key: values.SUPABASE_SERVICE_ROLE_KEY, fetch: storageFetch } })
  const requests: { method: string; path: string; bearer: boolean; privilegedHeader: boolean }[] = []
  server.on('request', (request) => {
    requests.push({ method: request.method ?? '', path: request.url ?? '', bearer: /^Bearer \S+$/.test(request.headers.authorization ?? ''),
      privilegedHeader: Boolean(request.headers.apikey || request.headers['x-database-url'] || request.headers['x-service-role-key']) })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Disposable HTTP server has no loopback address.')
  let open = true
  return { url: `http://127.0.0.1:${address.port}`, requests, cleanup: async (): Promise<void> => {
    if (!open) return
    open = false
    await new Promise<void>((resolve, reject) => {
      const force = setTimeout(() => server.closeAllConnections(), 10_000)
      force.unref()
      server.close((error) => { clearTimeout(force); error ? reject(error) : resolve() })
      server.closeIdleConnections()
    })
    for (const [reference, ownership] of ownedPhotos) {
      await removeTestPhoto(reference)
      ownership.forget()
    }
  } }
}
