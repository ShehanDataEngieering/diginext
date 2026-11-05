import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { signInTestAccount } from '../support/authAccount'
import { ownedIdentity } from '../support/ownedIdentity'

test('native Settings account lifecycle saves real provider outcomes through authenticated service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let owned: Awaited<ReturnType<typeof ownedIdentity>> | undefined
  const password = `Test-${randomUUID()}-aA1!`
  const replacement = `Test-${randomUUID()}-bB2!`
  desktop.protectSecret(password)
  desktop.protectSecret(replacement)
  try {
    owned = await ownedIdentity()
    await signInDesktop(desktop)
    const page = desktop.page
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByText('Loading users…', { exact: true })).toHaveCount(0)
    await page.getByLabel('Email', { exact: true }).fill(owned.email)
    await page.getByLabel('Temporary password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Add user', exact: true }).click()
    const row = page.locator('div.group').filter({ has: page.getByText(owned.email, { exact: true }) })
    await expect(row, 'created account must appear in native Settings').toBeVisible()
    await page.locator('[data-sonner-toast]').filter({ has: page.getByText('User created', { exact: true }) }).getByRole('button', { name: 'Close toast', exact: true }).click()
    const savedId = await page.evaluate(async (email) => (await window.api.users.list('ignored-label')).find((u) => u.email === email)?.id, owned.email)
    assert.equal(typeof savedId, 'string', 'created identity must have a public saved ID')
    owned.recordId(savedId!)
    let session = await signInTestAccount(owned.email, password)
    desktop.protectSecret(session.token)
    await row.getByTitle(`Reset password for ${owned.email}`, { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Reset password', exact: true })
    await dialog.getByLabel('New password', { exact: true }).fill(replacement)
    await dialog.getByRole('button', { name: 'Set password', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await page.locator('[data-sonner-toast]').filter({ has: page.getByText('Password updated', { exact: true }) }).getByRole('button', { name: 'Close toast', exact: true }).click()
    session = await signInTestAccount(owned.email, replacement)
    desktop.protectSecret(session.token)
    await assert.rejects(() => signInTestAccount(owned!.email, password), /Disposable provider sign-in failed/)
    page.on('dialog', (dialog) => dialog.accept())
    await row.getByTitle(`Disable ${owned.email}`, { exact: true }).click()
    await expect(row.getByText('Disabled', { exact: true })).toBeVisible()
    await page.locator('[data-sonner-toast]').filter({ has: page.getByText('User disabled', { exact: true }) }).getByRole('button', { name: 'Close toast', exact: true }).click()
    await assert.rejects(() => signInTestAccount(owned!.email, replacement), /Disposable provider sign-in failed/)
    await row.getByTitle(`Enable ${owned.email}`, { exact: true }).click()
    await expect(row.getByText('Disabled', { exact: true })).toHaveCount(0)
    await page.locator('[data-sonner-toast]').filter({ has: page.getByText('User enabled', { exact: true }) }).getByRole('button', { name: 'Close toast', exact: true }).click()
    session = await signInTestAccount(owned.email, replacement)
    desktop.protectSecret(session.token)
    await row.getByTitle(`Remove ${owned.email}`, { exact: true }).click()
    await expect(row, 'deleted account must disappear from native Settings').toHaveCount(0)
    await assert.rejects(() => signInTestAccount(owned!.email, replacement), /Disposable provider sign-in failed/)
    // Qualify transport RED only after the real native/provider lifecycle succeeded.
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) assert.ok(desktop.service.requests.some((request) =>
      request.method === method && request.path.startsWith('/v1/users') && request.bearer),
    `account ${method} must cross the independently authenticated service`)
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally {
    try { await owned?.cleanup() } finally { await desktop.cleanup() }
  }
})

test('native Settings directory failure is visible and retries the saved accounts', { timeout: 180_000 }, async () => {
  let failing = true
  const desktop = await launchTestDesktop({ accountsFetch: async (input, init) => {
    if (failing) return new Response('private provider diagnostic', { status: 503 })
    return fetch(input, init)
  } })
  try {
    await signInDesktop(desktop)
    await desktop.page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'directory failure must be visible').toContainText('Inventory service is unavailable')
    await expect(desktop.page.getByText('No users found.', { exact: true })).toHaveCount(0)
    failing = false
    await desktop.page.getByRole('button', { name: 'Retry users', exact: true }).click()
    await expect(desktop.page.locator('div.group').filter({ has: desktop.page.getByText(desktop.email, { exact: true }) }),
      'directory retry must recover the saved staff account').toBeVisible()
    await expect(desktop.page.getByRole('alert')).toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

async function assertAccountsDenied(desktop: Awaited<ReturnType<typeof launchTestDesktop>>, label: string): Promise<void> {
  const results = await desktop.page.evaluate(async () => {
    const id = '00000000-0000-0000-0000-000000000000'
    const actions = [() => window.api.users.list('caller-label'),
      () => window.api.users.create('caller-label', { email: '', password: '' }),
      () => window.api.users.delete('caller-label', id),
      () => window.api.users.setPassword('caller-label', id, ''),
      () => window.api.users.setDisabled('caller-label', id, true)]
    const results: string[] = []
    for (const action of actions) {
      try { await action(); results.push('allowed') } catch (error) { results.push(String(error)) }
    }
    return results
  })
  for (let i = 0; i < results.length; i++) assert.match(results[i], /Not authorized — a valid session in the trusted app window is required/,
    `account operation ${i} must deny ${label} at main`)
}

test('native account boundary rejects unbound forged expired disabled and signed-out sessions', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await desktop.electron.evaluate(() => {
      const original = globalThis.fetch
      Reflect.set(globalThis, '__accountNetwork', { original, privileged: false, admin: false })
      globalThis.fetch = async (input, init) => {
        const state = Reflect.get(globalThis, '__accountNetwork')
        const headers = new Headers(init?.headers)
        if (String(input).includes('/auth/v1/')) {
          if (headers.get('apikey') === process.env.SUPABASE_SERVICE_ROLE_KEY) state.privileged = true
          if (String(input).includes('/auth/v1/admin/')) state.admin = true
        }
        return original(input, init)
      }
    })
    await assertAccountsDenied(desktop, 'unbound caller')
    assert.equal(desktop.service.requests.some((r) => r.path.startsWith('/v1/users')), false)
    await signInDesktop(desktop)
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    const listed = await desktop.page.evaluate(async () => { try { return await window.api.users.list('forged-admin-label') } catch { return [] } })
    assert.equal(listed.find((u) => u.id === session.userId)?.isAdmin, false, 'ordinary staff retain account management')
    for (const token of ['invalid', `${session.token.split('.').slice(0, 2).join('.')}.forged`]) {
      desktop.protectSecret(token)
      assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), token), false)
      await assertAccountsDenied(desktop, 'forged caller')
    }
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    await desktop.electron.evaluate((_electron, now) => {
      Reflect.set(globalThis, '__accountClock', Date.now)
      Date.now = () => now
    }, (session.expiresAt + 1) * 1000)
    await assertAccountsDenied(desktop, 'expired caller')
    await desktop.electron.evaluate(() => { Date.now = Reflect.get(globalThis, '__accountClock'); Reflect.deleteProperty(globalThis, '__accountClock') })
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    await desktop.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await assertAccountsDenied(desktop, 'signed-out caller')
    await signInDesktop(desktop)
    const { loadTestEnvironment } = await import('../support/environment')
    const values = loadTestEnvironment()
    const disabled = await fetch(`${values.SUPABASE_URL}/auth/v1/admin/users/${session.userId}`, { method: 'PUT',
      headers: { apikey: values.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${values.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ban_duration: '876000h' }) })
    assert.equal(disabled.ok, true, 'owned staff disable precondition')
    await assertAccountsDenied(desktop, 'disabled caller')
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), false)
    const network = await desktop.electron.evaluate(() => {
      const { privileged, admin } = Reflect.get(globalThis, '__accountNetwork')
      return { privileged, admin }
    })
    assert.equal(network.admin, false, 'main must never call the account admin provider')
    assert.equal(network.privileged, false, 'main verification must use only the public Auth key')
  } catch (error) { throw desktop.redact(error) } finally {
    try { await desktop.electron.evaluate(() => {
      const clock = Reflect.get(globalThis, '__accountClock'); if (clock) Date.now = clock
      const state = Reflect.get(globalThis, '__accountNetwork'); if (state) globalThis.fetch = state.original
    }) } finally { await desktop.cleanup() }
  }
})

test('native account provider failures retain create and password forms for retry', { timeout: 180_000 }, async () => {
  let failure = 'POST'
  const desktop = await launchTestDesktop({ accountsFetch: async (input, init) => {
    if (init?.method === failure) return new Response(JSON.stringify({ diagnostic: 'private-provider-body', request: init.body }), { status: 500 })
    return fetch(input, init)
  } })
  let owned: Awaited<ReturnType<typeof ownedIdentity>> | undefined
  const password = `Test-${randomUUID()}-aA1!`
  const replacement = `Test-${randomUUID()}-bB2!`
  desktop.protectSecret(password); desktop.protectSecret(replacement)
  try {
    owned = await ownedIdentity()
    await signInDesktop(desktop)
    const page = desktop.page
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByLabel('Email', { exact: true }).fill(owned.email)
    await page.getByLabel('Temporary password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Add user', exact: true }).click()
    await expect(page.getByRole('alert'), 'account create failure must be visible').toContainText('Inventory service is unavailable')
    assert.equal(await page.getByLabel('Temporary password', { exact: true }).evaluate((input: HTMLInputElement, expected) => input.value === expected && input.type === 'password', password), true,
      'account create failure must retain the masked password')
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(owned.email)
    assert.equal((await page.getByRole('alert').innerText()).includes(password), false, 'account errors must not echo passwords')
    await expect(page.getByRole('alert')).not.toContainText('private-provider-body')
    await expect(page.getByRole('alert'), 'account errors must omit IPC internals').not.toContainText('users:create')
    failure = ''
    await page.getByRole('button', { name: 'Add user', exact: true }).click()
    const row = page.locator('div.group').filter({ has: page.getByText(owned.email, { exact: true }) })
    await expect(row).toBeVisible()
    const savedId = await page.evaluate(async (email) => (await window.api.users.list('ignored-label')).find((u) => u.email === email)?.id, owned.email)
    assert.equal(typeof savedId, 'string', 'retried identity must have a public saved ID')
    owned.recordId(savedId!)
    failure = 'PUT'
    await row.getByTitle(`Reset password for ${owned.email}`, { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Reset password', exact: true })
    await dialog.getByLabel('New password', { exact: true }).fill(replacement)
    await dialog.getByRole('button', { name: 'Set password', exact: true }).click()
    const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'Could not update password' })
    await expect(toast, 'account password failure must be visible').toContainText('Inventory service is unavailable')
    assert.equal(await dialog.getByLabel('New password', { exact: true }).evaluate((input: HTMLInputElement, expected) => input.value === expected && input.type === 'password', replacement), true,
      'account password failure must retain the masked password')
    const previous = await signInTestAccount(owned.email, password); desktop.protectSecret(previous.token)
    await assert.rejects(() => signInTestAccount(owned!.email, replacement))
    failure = ''
    await dialog.getByRole('button', { name: 'Set password', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    const updated = await signInTestAccount(owned.email, replacement); desktop.protectSecret(updated.token)
    await assert.rejects(() => signInTestAccount(owned!.email, password))
  } catch (error) { throw desktop.redact(error) } finally { try { await owned?.cleanup() } finally { await desktop.cleanup() } }
})

test('native account operations retain independent service authentication', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ serviceAuthKey: 'synthetic-invalid-public-key' })
  try {
    await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(desktop.page.getByRole('alert')).toContainText('Sign out and sign in again', { timeout: 30_000 })
    const results = await desktop.page.evaluate(async () => {
      const id = '00000000-0000-0000-0000-000000000000'
      const results: string[] = []
      for (const action of [() => window.api.users.list('label'), () => window.api.users.create('label', { email: '', password: '' }),
        () => window.api.users.delete('label', id), () => window.api.users.setPassword('label', id, ''), () => window.api.users.setDisabled('label', id, true)]) {
        try { await action(); results.push('allowed') } catch (error) { results.push(String(error)) }
      }
      return results
    })
    for (const result of results) assert.match(result, /Sign out and sign in again/, 'account operations must retain independent service authentication')
    assert.equal(desktop.service.requests.filter((r) => r.path.startsWith('/v1/users') && r.bearer).length, 5)
    assert.equal(desktop.service.requests.some((r) => r.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
