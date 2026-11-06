import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { MaintenanceHistory, Vehicle, BillOriginalContent } from '../../src/shared/ipc'
import { originalPdf } from '../support/billOriginals'
import { maintenanceFixture, billInput } from '../support/maintenance'
import { loadTestEnvironment } from '../support/environment'

function forwardHeaders(input: IncomingHttpHeaders | Headers): Headers {
  const headers = new Headers()
  if (input instanceof Headers) input.forEach((value, key) => headers.set(key, value))
  else for (const [key, value] of Object.entries(input)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value)
  for (const name of ['host', 'connection', 'content-length', 'transfer-encoding', 'content-encoding']) headers.delete(name)
  return headers
}

test('original recovery retains unconfirmed intent after lost response and a late real provider write', { timeout: 150000 }, async () => {
  const values = loadTestEnvironment()
  const providerOrigin = new URL(values.SUPABASE_URL).origin
  const events: string[] = []
  let captured: { reference: string; url: string; headers: Headers; body: Buffer } | undefined
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let late: Promise<{ status: number }> | undefined
  const gateway = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const body = Buffer.concat(chunks)
      const url = new URL(request.url!, providerOrigin)
      assert.equal(url.origin, providerOrigin)
      assert.ok(url.pathname.startsWith('/storage/v1/'))
      const headers = forwardHeaders(request.headers)
      const upload = request.method === 'POST' && /\/object\/photos\/bill-original-/.test(url.pathname)
      if (upload && !captured) {
        captured = { reference: url.pathname.split('/').at(-1)!, url: url.href, headers, body }
        events.push('upload-captured')
        // A real HTTP connection failure, not an application-action or Response stub.
        late = (async () => {
          await gate
          events.push('late-provider-forward-start')
          const actual = await fetch(url, { method: 'POST', headers, body, redirect: 'error' })
          await actual.arrayBuffer()
          events.push('late-provider-forward-complete')
          return { status: actual.status }
        })()
        response.destroy()
        events.push('upload-response-connection-destroyed')
        return
      }
      if (upload && url.href === captured?.url) { response.destroy(); return }
      const actual = await fetch(url, { method: request.method, headers, body: body.length ? body : undefined, redirect: 'error' })
      const bytes = Buffer.from(await actual.arrayBuffer())
      if (request.method === 'DELETE') events.push('actual-delete-complete')
      response.writeHead(actual.status, Object.fromEntries(forwardHeaders(actual.headers)))
      response.end(bytes)
    } catch { response.destroy() }
  })
  await new Promise<void>(resolve => gateway.listen(0, '127.0.0.1', resolve))
  const address = gateway.address(); assert.ok(address && typeof address !== 'string')
  const transport: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    assert.equal(url.origin, providerOrigin)
    const action = fetch(`http://127.0.0.1:${address.port}${url.pathname}${url.search}`, {
      method: request.method, headers: request.headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : Buffer.from(await request.arrayBuffer()), redirect: 'error'
    })
    return action
  }
  let fixture: Awaited<ReturnType<typeof maintenanceFixture>> | undefined
  try {
    fixture = await maintenanceFixture({ storageFetch: transport })
    const r = fixture
    const v = await r.create<Vehicle>('/v1/vehicles', { registrationNumber: 'LATE18', vehicleType: 'Van', owner: 'Diginext' })
    const historyPath = `/v1/vehicles/${v.id}/maintenance`
    const before = await r.create<MaintenanceHistory>(historyPath, billInput())
    const path = `${historyPath}/${before.bills[0].id}/original`
    const result = await r.request(path, 'POST', { extension: '.pdf', dataBase64: originalPdf.toString('base64') })
    assert.equal(result.status, 503, 'lost upload acknowledgement must report safe failure')
    events.push('application-returned-503-after-finally')
    assert.ok(captured && late, 'gateway must capture the actual outgoing original request')
    assert.deepEqual(captured.body, originalPdf, 'gateway must retain the exact outgoing original bytes')
    assert.equal(events.includes('late-provider-forward-start'), false, 'provider write must remain gated until application cleanup has finished')
    assert.deepEqual(await r.read(historyPath), before, 'lost upload response must preserve public bill facts and audit')
    assert.equal(await r.read(path), null, 'lost upload response must not claim attachment saved')
    events.push('public-no-false-save-confirmed')
    release()
    const completed = await late
    assert.ok(completed.status >= 200 && completed.status < 300, 'late forward must actually succeed at real private Storage')
    const bytes = await fetch(captured.url, { headers: captured.headers })
    assert.equal(bytes.status, 200, 'actual late provider bytes must exist')
    assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), originalPdf)
    events.push('late-original-bytes-confirmed')
    assert.equal(await r.read(path), null, 'late storage bytes must not fabricate a saved public attachment')
    const intent = await r.database.db.queryOne('SELECT reference, ready_at FROM bill_original_cleanup WHERE reference = ?', [captured.reference])
    // The only private SQL oracle here is this run's exact recovery-bookkeeping invariant.
    const record = { events, providerStatus: completed.status, actualBytesVerified: true, publicBillAndAttachmentVerified: true, exactIntentRetained: Boolean(intent), intentUnconfirmed: intent?.ready_at === null }
    if (process.env.DIGINEXT_RECOVERY_CASE_DIRECTORY) writeFileSync(join(process.env.DIGINEXT_RECOVERY_CASE_DIRECTORY, 'lost-ack-ordering.json'), JSON.stringify(record, null, 2), { mode: 0o600 })
    assert.ok(intent, 'late acknowledged-loss original must retain its exact unconfirmed recovery intent')
    assert.equal(intent.ready_at, null, 'lost acknowledgement must never make the recovery intent cleanup-ready')
    await r.database.db.query("UPDATE bill_original_cleanup SET created_at=CURRENT_TIMESTAMP-INTERVAL '2 hours' WHERE reference=?", [captured.reference])
    const retry = await r.request(path, 'POST', { extension: '.pdf', dataBase64: originalPdf.toString('base64') })
    assert.equal(retry.status, 201, 'a new confirmed upload must remain retryable after an unknown prior write')
    assert.equal((await r.read<BillOriginalContent>(path)).dataBase64, originalPdf.toString('base64'))
    assert.deepEqual(await r.read(historyPath), before, 'confirmed attachment retry must not duplicate or rewrite the bill')
    const retained = await r.database.db.queryOne('SELECT reference, ready_at FROM bill_original_cleanup WHERE reference = ?', [captured.reference])
    assert.ok(retained, 'uncertain late-write intent must survive bounded retry cleanup')
    assert.equal(retained.ready_at, null)
    const stillOwned = await fetch(captured.url, { headers: captured.headers })
    assert.equal(stillOwned.status, 200, 'retry cleanup must not erase the unconfirmed late original')
    assert.deepEqual(Buffer.from(await stillOwned.arrayBuffer()), originalPdf)
    events.push('confirmed-retry-preserved-unknown-intent-and-bytes')
    if (process.env.DIGINEXT_RECOVERY_CASE_DIRECTORY) writeFileSync(join(process.env.DIGINEXT_RECOVERY_CASE_DIRECTORY, 'lost-ack-retry.json'), JSON.stringify({ events, confirmedRetryStatus: retry.status, exactIntentStillUnconfirmed: true, lateBytesStillPresent: true, billUnchanged: true }, null, 2), { mode: 0o600 })
  } finally {
    release()
    // Forward/await the retained request even when RED finds that the intent disappeared.
    try { await late } finally {
      try { await fixture?.cleanup() } finally {
        await new Promise<void>(resolve => { gateway.closeAllConnections(); gateway.close(() => resolve()) })
      }
    }
  }
})
