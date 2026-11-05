import type { DatabaseAdapter } from '../../src/main/db/adapter'
import { createInventoryServer } from '../../src/service/server'
import { loadTestEnvironment } from './environment'

/** Real application HTTP server, scoped to the caller's owned disposable database. */
export async function startTestService(db: DatabaseAdapter, options: { authKey?: string } = {}) {
  const values = loadTestEnvironment()
  const server = createInventoryServer({ db, auth: { url: values.SUPABASE_URL, key: options.authKey ?? values.VITE_SUPABASE_ANON_KEY } })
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
  } }
}
