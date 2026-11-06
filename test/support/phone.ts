import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:https'
import { request as proxyRequest } from 'node:http'
import { chromium, type BrowserContext, type Page } from 'playwright'
import { loadTestEnvironment } from './environment'
import { unitStayFixture } from './unitStays'

/** Guarded real Auth/HTTP/Postgres with a disposable TLS termination/static host.
 * Browser never receives the service/admin environment. TLS trust bypass is
 * confined to this owned Chromium context and its ephemeral loopback certificate.
 */
export async function phoneFixture() {
  const values = loadTestEnvironment() // before cert/profile/build/provider effects
  const directory = mkdtempSync(join(tmpdir(), 'diginext-phone25-'))
  let f: Awaited<ReturnType<typeof unitStayFixture>>
  try { f = await unitStayFixture() } catch { rmSync(directory, { recursive: true, force: true }); throw new Error('Owned Auth/database precondition failed; no feature result.') }
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  let https: ReturnType<typeof createServer> | undefined
  try {
    const serviceUrl = new URL((await f.request('/v1/projects')).url).origin
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'phone.vite.config.ts', '--outDir', join(directory, 'site')], {
      env: { PATH: process.env.PATH, VITE_SUPABASE_URL: values.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY }, stdio: 'pipe'
    })
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(directory, 'tls.key'), '-out', join(directory, 'tls.crt'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost'], { stdio: 'pipe' })
    https = createServer({ key: readFileSync(join(directory, 'tls.key')), cert: readFileSync(join(directory, 'tls.crt')) }, (req, res) => {
      if (req.url?.startsWith('/v1/')) {
        const proxy = proxyRequest(`${serviceUrl}${req.url}`, { method: req.method, headers: { authorization: req.headers.authorization ?? '', 'content-type': req.headers['content-type'] ?? 'application/json' } }, upstream => { res.writeHead(upstream.statusCode!, upstream.headers); upstream.pipe(res) })
        proxy.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() }); req.pipe(proxy); return
      }
      const path = req.url === '/phone/' ? join(directory, 'site/index.html') : /^\/phone\/assets\/[\w.-]+$/.test(req.url ?? '') ? join(directory, 'site', req.url!.slice('/phone/'.length)) : ''
      if (!path || !existsSync(path)) { res.writeHead(404).end(); return }
      res.setHeader('Content-Type', extname(path) === '.js' ? 'text/javascript' : extname(path) === '.css' ? 'text/css' : 'text/html')
      res.end(readFileSync(path))
    })
    await new Promise<void>(resolve => https!.listen(0, '127.0.0.1', resolve))
    const address = https.address()
    if (!address || typeof address === 'string') throw new Error('No owned HTTPS port')
    const origin = `https://127.0.0.1:${address.port}`
    browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, env: { PATH: process.env.PATH!, HOME: directory } })
    const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } })
    const matrices = JSON.parse(readFileSync('test/fixtures/phoneQr.json', 'utf8')) as Record<string, { size: number; data: number[] }>
    const installCamera = async (context: BrowserContext) => context.addInitScript({ content: `window.phoneQrMatrices=${JSON.stringify(matrices)};\n${readFileSync('test/fixtures/phoneCamera.js', 'utf8')}` })
    await installCamera(context)
    const page = await context.newPage()
    page.on('pageerror', e => console.log('Owned browser script error:', e.message))
    const cleanup = async () => {
      try { await browser?.close() } finally {
        try { if (https) { https.closeAllConnections(); await new Promise<void>((resolve, reject) => https!.close(e => e ? reject(e) : resolve())) } }
        finally { try { await f.cleanup() } finally { rmSync(directory, { recursive: true, force: true }) } }
      }
    }
    const signIn = async (page: Page, account = f.account) => {
      await page.goto(`${origin}/phone/`)
      await page.getByLabel('Email', { exact: true }).fill(account.email)
      await page.getByLabel('Password', { exact: true }).fill(account.password)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    }
    const scan = async (page: Page, code = 'HTTP-12') => {
      await page.evaluate(code => { (window as unknown as { phoneCameraFixture: { code: string } }).phoneCameraFixture.code = code }, code)
      await page.getByRole('button', { name: 'Start camera', exact: true }).click()
    }
    const redact = (error: unknown) => {
      let text = error instanceof Error ? error.message : String(error)
      for (const secret of [f.account.password, f.account.email, values.SUPABASE_SERVICE_ROLE_KEY, values.POSTGRES_CONNECTION_STRING]) text = text.replaceAll(secret, '[owned fixture redacted]')
      const safe = new Error(text)
      if (error instanceof Error && error.name === 'AssertionError') { safe.name = 'AssertionError'; Object.assign(safe, { code: 'ERR_ASSERTION' }) }
      return safe
    }
    return { ...f, redact, page, context, origin, browser, signIn, scan, installCamera, cleanup, directory }
  } catch (error) {
    await browser?.close(); https?.closeAllConnections(); https?.close(); await f.cleanup(); rmSync(directory, { recursive: true, force: true })
    // Don't publish exec child stdout/environment/provider identity on failures.
    throw new Error(error instanceof Error && !('stdout' in error) ? error.message : 'Owned phone test setup failed; inspect private local diagnostics.')
  }
}
