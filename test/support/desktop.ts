import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from 'playwright'
import { createTestDatabase } from './database'
import { loadTestEnvironment } from './environment'
import { createTestAccount } from './authAccount'
import type { DatabaseAdapter } from '../../src/main/db/adapter'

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

export async function launchTestDesktop(options: { prepareDatabase?: (db: DatabaseAdapter) => Promise<void> } = {}) {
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
  const diagnostics: string[] = []
  const redact = (error: unknown): Error => {
    let message = (error instanceof Error ? error.message : String(error)) + '\n' + diagnostics.slice(-8).join('\n')
    for (const secret of [account?.password ?? '', ...Object.values(values).filter((v) => v.length > 15)]) if (secret) message = message.replaceAll(secret, '[redacted]')
    return new Error(message)
  }
  const cleanup = async (): Promise<void> => {
    try { await electron?.close() } finally {
      try {
        await account?.cleanup()
      } finally {
        try { await database.cleanup() } finally { rmSync(directory, { recursive: true, force: true }) }
      }
    }
  }
  try {
    await options.prepareDatabase?.(database.db)
    account = await createTestAccount()
    // Build outside the running app's bundle. No privileged value is compiled into the renderer.
    execFileSync(resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'out')], {
      cwd: process.cwd(), env: environment, stdio: 'pipe', timeout: 90_000
    })
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: 'diginext-disposable-test', main: './out/main/index.js' }))
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
    writeFileSync(join(directory, '.env.test.local'), Object.entries({ ...values,
      DIGINEXT_TEST_SCHEMA: database.schema, DIGINEXT_TEST_PROFILE_DIRECTORY: profile,
      DIGINEXT_TEST_DOCUMENTS_DIRECTORY: documents
    }).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('\n'), { mode: 0o600 })
    // Do not inherit Chromium remote URLs, Node options or production credentials.
    const childEnvironment: Record<string, string> = {}
    for (const name of ['PATH', 'HOME', 'USER', 'LANG', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS']) {
      if (environment[name]) childEnvironment[name] = environment[name]!
    }
    const start = async () => {
      const application = await _electron.launch({ executablePath: require('electron'), args: [directory, '--ozone-platform=x11'], env: childEnvironment, timeout: 30_000 })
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
      email: account.email, password: account.password, profile, database, cleanup, redact
    }
  } catch (error) { await cleanup(); throw redact(error) }
}
