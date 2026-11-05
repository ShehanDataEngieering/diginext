import assert from 'node:assert/strict'
import { test } from 'node:test'
import { launchTestDesktop } from '../support/desktop'
import { signInTestAccount } from '../support/authAccount'
import { delayProviderVerification, signInDesktop } from '../support/desktopAuthorization'

test('a token expiring while verification is pending cannot authorize a queued write', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    delayed = await delayProviderVerification(desktop)
    const writing = desktop.page.evaluate(async () => {
      try { await window.api.items.create({ category: 'Test', name: 'Expired queued save', initialStock: 0 }); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    try {
      await delayed.waitUntilReceived()
      await desktop.electron.evaluate((_electron, now) => {
        Reflect.set(globalThis, '__diginextRestoreTestClock', Date.now)
        Date.now = () => now
      }, (session.expiresAt + 1) * 1000)
    } finally { await delayed.release() }
    assert.match(await writing, /Not authorized/, 'expiry before authorization completes must prevent the write')
    await desktop.electron.evaluate(() => { Date.now = Reflect.get(globalThis, '__diginextRestoreTestClock') })
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.items.list()), [], 'no expired queued save was persisted')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      await delayed?.restore()
      await desktop.electron.evaluate(() => {
        const original = Reflect.get(globalThis, '__diginextRestoreTestClock')
        if (original) Date.now = original
        Reflect.deleteProperty(globalThis, '__diginextRestoreTestClock')
      })
    } finally { await desktop.cleanup() }
  }
})
