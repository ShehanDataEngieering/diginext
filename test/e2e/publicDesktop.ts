import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { _electron } from 'playwright'
import { expect } from 'playwright/test'
import { loadTestEnvironment } from '../support/environment'

// Seam: real native main/preload/renderer startup, with only public runtime input.
// The build controller may hold guarded TEST configuration; the desktop never receives it.
test('public-only native desktop opens sign-in without database or service-role settings', { timeout: 120_000 }, async () => {
  const values = loadTestEnvironment()
  const directory = mkdtempSync(join(tmpdir(), 'diginext09-public-'))
  let application: Awaited<ReturnType<typeof _electron.launch>> | undefined
  try {
    for (const name of ['profile', 'documents']) mkdirSync(join(directory, name))
    execFileSync(resolve('node_modules/.bin/electron-vite'), ['build', '--mode', 'test', '--outDir', join(directory, 'out')], { stdio: 'pipe', timeout: 90_000 })
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: 'public-desktop-tracer', main: './out/main/index.js' }))
    const publicValues = {
      SUPABASE_URL: values.SUPABASE_URL, VITE_SUPABASE_URL: values.VITE_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: values.VITE_SUPABASE_ANON_KEY, DIGINEXT_SERVICE_URL: 'http://127.0.0.1:3210',
      DIGINEXT_TEST_PROFILE_DIRECTORY: join(directory, 'profile'), DIGINEXT_TEST_DOCUMENTS_DIRECTORY: join(directory, 'documents')
    }
    writeFileSync(join(directory, '.env.test.local'), Object.entries(publicValues).map(([k,v]) => `${k}=${JSON.stringify(v)}`).join('\n'), { mode: 0o600 })
    const env = Object.fromEntries(['PATH', 'HOME', 'USER', 'LANG', 'DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]!]))
    application = await _electron.launch({ executablePath: require('electron'), args: [directory, '--ozone-platform=x11'], env, timeout: 30_000 })
    const startup = await Promise.race([
      application.firstWindow({ timeout: 20_000 }).then((page) => ({ page, missing: false })),
      new Promise<{ page?: never; missing: boolean }>((resolve) => {
        application!.process().stderr?.on('data', (data) => {
          if (/Missing settings.*DATABASE_TYPE.*POSTGRES_CONNECTION_STRING.*SUPABASE_SERVICE_ROLE_KEY/s.test(String(data))) resolve({ missing: true })
        })
      })
    ])
    assert.equal(startup.missing, false, 'Public-only native startup must not require database or service-role settings (qualified startup configuration failure).')
    await expect(startup.page!.getByRole('button', { name: 'Sign In', exact: true })).toBeVisible()
    assert.equal(await application.evaluate(({ app }) => app.getPath('userData')), join(directory, 'profile'))
  } finally {
    await application?.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
