import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { parse } from 'dotenv'
import { readDisposableEnvironment } from './disposableEnvironment'

/** The entire distributed configuration contract. Never spread a private file. */
export function publicDesktopConfiguration(values: Record<string, string>, mode: string): Record<string, string> {
  const url = values.VITE_SUPABASE_URL ?? ''
  const key = values.VITE_SUPABASE_ANON_KEY ?? ''
  let parsed: URL
  try { parsed = new URL(url) } catch { throw new Error('Missing or invalid public Auth URL.') }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/' ||
      (values.SUPABASE_URL && values.SUPABASE_URL !== url)) throw new Error('Public Auth URLs must match and use HTTPS.')
  let role = ''
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role } catch { /* Publishable keys are opaque. */ }
  if (!key.trim() || key.startsWith('sb_secret_') || role === 'service_role') throw new Error('A public Auth client key is required.')
  const service = values.DIGINEXT_SERVICE_URL ?? (mode !== 'production' ? 'http://127.0.0.1:3210' : '')
  let origin: URL
  try { origin = new URL(service) } catch { throw new Error('A public inventory service origin is required.') }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' ||
      (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && loopback && mode !== 'production')) ||
      (mode === 'test' && !loopback)) throw new Error('Invalid public inventory service origin.')
  return { SUPABASE_URL: url, VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key, DIGINEXT_SERVICE_URL: service }
}

function assertDevelopmentTarget(values: Record<string, string>, mode: string, projectDirectory: string): void {
  if (mode === 'development') {
    if (!values.DIGINEXT_DEV_PROJECT_REF || values.VITE_SUPABASE_URL !== `https://${values.DIGINEXT_DEV_PROJECT_REF}.supabase.co`) throw new Error('Development Auth URL must match DIGINEXT_DEV_PROJECT_REF.')
    for (const name of ['.env.production.local', '.env']) {
      const file = join(projectDirectory, name)
      if (!existsSync(file)) continue
      const production = parse(readFileSync(file))
      if ([production.SUPABASE_URL, production.VITE_SUPABASE_URL].includes(values.VITE_SUPABASE_URL)) throw new Error('Development cannot use the configured production project.')
    }
  }
}

export function readDesktopEnvironment(mode: string, projectDirectory: string): Record<string, string> {
  const filename = join(projectDirectory, `.env.${mode}.local`)
  const values = mode === 'test' ? readDisposableEnvironment(process.env.DIGINEXT_TEST_CONFIG, projectDirectory)
    : existsSync(filename) ? parse(readFileSync(filename)) : {}
  assertDevelopmentTarget(values, mode, projectDirectory)
  return publicDesktopConfiguration(values, mode)
}

export function readRendererEnvironment(mode: string, projectDirectory: string): Record<string, string> {
  const values = readDesktopEnvironment(mode, projectDirectory)
  return { VITE_SUPABASE_URL: values.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY }
}

export function loadRuntimeEnvironment(options: {
  mode: string; packaged: boolean; projectDirectory: string; resourcesDirectory: string;
  publicConfiguration?: Record<string, string>; environment?: NodeJS.ProcessEnv
}): void {
  const environment = options.environment ?? process.env
  // Packaged runtime uses the same allowlisted build input as its renderer.
  const values = options.packaged ? options.publicConfiguration ?? {} : parse(readFileSync(join(options.projectDirectory, `.env.${options.mode}.local`)))
  assertDevelopmentTarget(values, options.mode, options.projectDirectory)
  const selected = publicDesktopConfiguration(values, options.mode)
  if (options.mode === 'test') {
    if (selected.VITE_SUPABASE_URL !== 'https://xgkdjutxcopdxrpmzrzo.supabase.co') throw new Error('[disposable-test] Unrecognized public test target.')
    for (const name of ['DIGINEXT_TEST_PROFILE_DIRECTORY', 'DIGINEXT_TEST_DOCUMENTS_DIRECTORY']) {
      const value = options.packaged ? environment[name] : values[name]
      if (!isAbsolute(value ?? '') || !existsSync(value!)) throw new Error('[disposable-test] Private test directories are required.')
      environment[name] = value
    }
  }
  Object.assign(environment, selected, { DIGINEXT_ENV: options.mode, ADMIN_EMAILS: '', ALLOWED_EMAILS: '', SEED_XLSX_PATH: '' })
}
