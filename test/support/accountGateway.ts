import { createServer } from 'node:http'
import { loadTestEnvironment } from './environment'

/** Real loopback transport. Held Auth requests and credentials stay in memory;
 * no provider response or application action is replaced with a fabricated result.
 */
export async function accountGateway() {
  const values = loadTestEnvironment()
  const origin = new URL(values.SUPABASE_URL).origin
  type Call = { path: string; method: string; headers: Record<string, string>; body: Buffer }
  let held: Call | undefined, late: Promise<number> | undefined, holdTarget = '', observedTarget = ''
  let writes = 0, forwardedWrites = 0
  const outcomes: { status: number; code: string | null }[] = []
  const forward = async (call: Call) => {
    if (call.method === 'PUT' && call.path === `/auth/v1/admin/users/${observedTarget}`) forwardedWrites++
    return fetch(origin + call.path, { method: call.method, headers: call.headers,
      body: ['GET', 'HEAD'].includes(call.method) ? undefined : new Uint8Array(call.body), redirect: 'error', signal: AbortSignal.timeout(15000) })
  }
  const server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const call: Call = { path: request.url!, method: request.method!, headers: {}, body: Buffer.concat(chunks) }
      for (const key of ['apikey', 'authorization', 'content-type']) if (typeof request.headers[key] === 'string') call.headers[key] = request.headers[key]
      if (call.method === 'PUT' && call.path === `/auth/v1/admin/users/${observedTarget}`) writes++
      if (call.method === 'PUT' && call.path === `/auth/v1/admin/users/${holdTarget}` && !held) {
        held = call
        // The real caller loses its response connection before the same captured
        // request is forwarded. Client abort cannot cancel the later provider I/O.
        response.destroy()
        return
      }
      const actual = await forward(call)
      const bytes = Buffer.from(await actual.arrayBuffer())
      if (call.method === 'PUT' && call.path === `/auth/v1/admin/users/${observedTarget}`) {
        let code: string | null = null
        try { const body = JSON.parse(bytes.toString()); const value = body.error_code ?? body.code; if (typeof value === 'string' && /^[a-z_]{1,60}$/.test(value)) code = value } catch { /* provider response stays private */ }
        outcomes.push({ status: actual.status, code })
      }
      response.writeHead(actual.status, { 'Content-Type': actual.headers.get('content-type') ?? 'application/json' })
      response.end(bytes)
    } catch { response.destroy() }
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() }) })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Owned account gateway has no loopback address.')
  const flush = async (): Promise<number | null> => {
    if (!held) return null
    late ??= (async () => { const response = await forward(held!); await response.arrayBuffer(); return response.status })()
    return late
  }
  const gatewayFetch: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.origin !== origin || !url.pathname.startsWith('/auth/v1/admin/users')) throw new Error('Account gateway refuses an unowned provider origin or operation.')
    return fetch(`http://127.0.0.1:${address.port}${url.pathname}${url.search}`, init)
  }
  return { fetch: gatewayFetch, holdNextReset: (id: string) => { holdTarget = id; observedTarget = id }, observe: (id: string) => { observedTarget = id },
    writes: () => writes, forwardedWrites: () => forwardedWrites, captured: () => !!held, outcomes, flush,
    cleanup: async () => { try { await flush() } finally { await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeIdleConnections() }) } } }
}
