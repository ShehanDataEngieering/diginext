import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after } from 'node:test'
import { _electron } from 'playwright'
import { createTestDatabase } from './database'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { loadTestEnvironment } from './environment'
import { createTestAccount } from './authAccount'
import { sourceIdentity } from './sourceIdentity'
import { startTestService } from './service'
import type { DatabaseAdapter } from '../../src/main/db/adapter'

const bundles = new Map<string, string>()
after(() => { for (const directory of bundles.values()) rmSync(directory, { recursive: true, force: true }) })

function testBundle(environment: NodeJS.ProcessEnv, values: Record<string, string>): string {
  // Reuse compilation, never profiles or persistence. Mutants have different source identities.
  const identity = createHash('sha256').update(JSON.stringify([
    sourceIdentity().inputTreeSha256, values.VITE_SUPABASE_URL, values.VITE_SUPABASE_ANON_KEY
  ])).digest('hex')
  const cached = bundles.get(identity)
  if (cached) return join(cached, 'out')
  const directory = mkdtempSync(join(tmpdir(), 'diginext-desktop-bundle-'))
  try {
    execFileSync(resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'out')], {
      cwd: process.cwd(), env: environment, stdio: 'pipe', timeout: 90_000
    })
    bundles.set(identity, directory)
    return join(directory, 'out')
  } catch (error) { rmSync(directory, { recursive: true, force: true }); throw error }
}

function displayEnvironment(): NodeJS.ProcessEnv {
  if (process.platform !== 'linux' || process.env.DISPLAY) return { ...process.env }
  const session = execFileSync('systemctl', ['--user', 'show-environment'], { encoding: 'utf8' })
  const result = { ...process.env }
  for (const line of session.split('\n')) {
    const index = line.indexOf('=')
    const name = line.slice(0, index)
    if (['DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY'].includes(name)) result[name] = line.slice(index + 1)
  }
  if (!result.DISPLAY) throw new Error('Native Electron tests need the active desktop DISPLAY (or an explicitly configured X server).')
  return result
}

export async function launchTestDesktop(options: { reminderOwner?: boolean; kitOwner?: boolean; packaged?: boolean; prepareDatabase?: (db: DatabaseAdapter) => Promise<void>; accountsFetch?: typeof globalThis.fetch; serviceAuthKey?: string; serviceUrl?: string; storageFetch?: typeof globalThis.fetch } = {}) {
  const values = loadTestEnvironment()
  const environment = displayEnvironment()
  const database = await createTestDatabase()
  const directory = mkdtempSync(join(tmpdir(), 'diginext-desktop-'))
  const profile = join(directory, 'profile')
  const documents = join(directory, 'documents')
  mkdirSync(profile)
  mkdirSync(documents)
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let electron: Awaited<ReturnType<typeof _electron.launch>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const diagnostics: string[] = []
  const protectedSecrets = new Set<string>()
  const redact = (error: unknown): Error => {
    let message = (error instanceof Error ? error.message : String(error)) + '\n' + diagnostics.slice(-8).join('\n')
    for (const secret of [...protectedSecrets, account?.password ?? '', ...Object.values(values).filter((v) => v.length > 15)]) if (secret) message = message.replaceAll(secret, '[redacted]')
    const sanitized = new Error(message)
    if (error instanceof Error && error.name === 'AssertionError') {
      sanitized.name = 'AssertionError'
      Object.assign(sanitized, { code: 'ERR_ASSERTION' })
    }
    return sanitized
  }
  const cleanup = async (): Promise<void> => {
    try { await electron?.close() } finally {
      try {
        try { await service?.cleanup() } finally { await account?.cleanup() }
      } finally {
        try { await database.cleanup() } finally { rmSync(directory, { recursive: true, force: true }) }
      }
    }
  }
  try {
    await options.prepareDatabase?.(database.db)
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    service = await startTestService(database.db, { kitAuthority: options.kitOwner ? { issuer: new URL('/auth/v1', values.SUPABASE_URL).href, subject: account.id } : undefined, reminders: options.reminderOwner ? { owner: { issuer: new URL('/auth/v1', values.SUPABASE_URL).href, subject: account.id } } : undefined, authKey: options.serviceAuthKey, storageFetch: options.storageFetch, accountsFetch: options.accountsFetch })
    // Build outside the running app's bundle. No privileged value is compiled into the renderer.
    let executablePath = require('electron') as string
    let packageDirectory: string | undefined
    if (options.packaged) {
      const buildConfig = join(directory, 'controller-test.config')
      writeFileSync(buildConfig, Object.entries({ ...values, DIGINEXT_SERVICE_URL: service.url }).map(([k,v]) => `${k}=${JSON.stringify(v)}`).join('\n'), { mode: 0o600 })
      execFileSync(resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'out')], {
        cwd: process.cwd(), env: { ...environment, DIGINEXT_TEST_CONFIG: buildConfig }, stdio: 'pipe', timeout: 90_000
      })
    } else cpSync(testBundle(environment, values), join(directory, 'out'), { recursive: true })
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ ...JSON.parse(require('node:fs').readFileSync(resolve('package.json'), 'utf8')), name: 'diginext-disposable-test', main: './out/main/index.js' }))
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
    writeFileSync(join(directory, '.env.test.local'), Object.entries({
      SUPABASE_URL: values.SUPABASE_URL, VITE_SUPABASE_URL: values.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY, DIGINEXT_TEST_PROFILE_DIRECTORY: profile,
      DIGINEXT_TEST_DOCUMENTS_DIRECTORY: documents, DIGINEXT_SERVICE_URL: options.serviceUrl ?? service.url
    }).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('\n'), { mode: 0o600 })
    // Do not inherit Chromium remote URLs, Node options or production credentials.
    const childEnvironment: Record<string, string> = {}
    for (const name of ['PATH', 'HOME', 'USER', 'LANG', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS']) {
      if (environment[name]) childEnvironment[name] = environment[name]!
    }
    if (options.packaged) {
      // Synthetic trap beside the app; never copy a production or TEST private file into a release.
      writeFileSync(join(directory, '.env.production.local'), 'POSTGRES_CONNECTION_STRING=postgresql://private-package-canary/forbidden\nSUPABASE_SERVICE_ROLE_KEY=private-package-canary-service-key\n')
      execFileSync(resolve('node_modules/.bin/electron-builder'), ['--projectDir', directory, '--config', resolve('electron-builder.yml'), '--linux', '--dir',
        '--config.electronDist=' + require('node:path').dirname(require('electron')),
        '--config.npmRebuild=false', '--config.directories.output=' + join(directory, 'release')], { cwd: process.cwd(), env: environment, stdio: 'pipe', timeout: 120_000 })
      packageDirectory = join(directory, 'release', 'linux-unpacked')
      executablePath = join(packageDirectory, 'diginext-disposable-test')
      childEnvironment.DIGINEXT_TEST_PROFILE_DIRECTORY = profile
      childEnvironment.DIGINEXT_TEST_DOCUMENTS_DIRECTORY = documents
    }
    const start = async () => {
      const application = await _electron.launch({ executablePath, args: [...(options.packaged ? [] : [directory]), '--ozone-platform=x11'], env: childEnvironment, timeout: 30_000 })
      electron = application
      application.process().stderr?.on('data', (data) => diagnostics.push(String(data)))
      application.process().on('exit', (code, signal) => diagnostics.push(`Electron exit: ${code}, ${signal}`))
      const page = await application.firstWindow({ timeout: 30_000 })
      page.on('pageerror', (error) => diagnostics.push(error.message))
      return { electron: application, page }
    }
    let current = await start()
    return {
      get electron() { return current.electron },
      get page() { return current.page },
      restart: async () => { await current.electron.close(); current = await start(); return current.page },
      email: account.email, password: account.password, profile, documents, packageDirectory, database, service, cleanup, redact, protectSecret: (secret: string) => { protectedSecrets.add(secret) }
    }
  } catch (error) { await cleanup(); throw redact(error) }
}
