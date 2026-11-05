import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('Settings sign-out revokes desktop access before provider logout finishes', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let received!: () => void
  const requested = new Promise<void>((resolve) => { received = resolve })
  try {
    await signInDesktop(desktop)
    await desktop.page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    // Hold only the external logout; the Settings click and main-process checks stay real.
    await desktop.page.route('**/auth/v1/logout*', async (route) => {
      received()
      await held
      await route.continue()
    })
    await desktop.page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await requested
    const result = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(result, /Not authorized/, 'Settings must clear authority before the provider responds')
    release()
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible({ timeout: 30_000 })
  } catch (error) { throw desktop.redact(error) } finally {
    release()
    try { await desktop.page.unrouteAll({ behavior: 'wait' }) } finally { await desktop.cleanup() }
  }
})
