import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ExcelJS from 'exceljs'
import { launchTestDesktop } from '../support/desktop'
import { assertProtectedOperationsDenied, delayProviderVerification, signInDesktop } from '../support/desktopAuthorization'
import { loadTestEnvironment } from '../support/environment'
import { recordFixture } from '../support/fixtures'
import { removeTestPhoto } from '../support/photo'

test('native session lifecycle protects inventory before sign-in and after sign-out', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await assertProtectedOperationsDenied(desktop)
    const result = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(result, /Not authorized/, 'the real main-process read must reject an anonymous caller')
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Authorized tool', initialStock: 0 }))
    assert.equal((await desktop.page.evaluate(() => window.api.items.list()))[0].name, 'Authorized tool')
    // Fail only the external logout request; sign-in and inventory actions remain real.
    let logoutRequested = false
    await desktop.page.route('**/auth/v1/logout*', (route) => { logoutRequested = true; return route.abort('failed') })
    await desktop.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    assert.equal(logoutRequested, true, 'the failure control must reach the actual provider logout request')
    await assertProtectedOperationsDenied(desktop)
    const signedOut = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(signedOut, /Not authorized/, 'sign-out must revoke main authority even when the provider logout request fails')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('a verified desktop session cannot read inventory after its token expires', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    await desktop.electron.evaluate((_electron, now) => {
      Reflect.set(globalThis, '__diginextRestoreTestClock', Date.now)
      Date.now = () => now
    }, (session.expiresAt + 1) * 1000)
    const expired = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(expired, /Not authorized/, 'an expired session must not authorize a protected read')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      await desktop.electron.evaluate(() => {
        const original = Reflect.get(globalThis, '__diginextRestoreTestClock')
        if (original) Date.now = original
        Reflect.deleteProperty(globalThis, '__diginextRestoreTestClock')
      })
    } finally { await desktop.cleanup() }
  }
})

test('the anonymous renderer cannot obtain privileged environment settings from preload', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    const exposed = await desktop.page.evaluate(() => {
      const bridge = Reflect.get(window, 'electron')
      const environments = [bridge?.process?.env ?? {}, Reflect.get(window, 'process')?.env ?? {}]
      return {
        genericBridge: bridge !== undefined,
        mainCredentials: environments.some((environment) => ['POSTGRES_CONNECTION_STRING', 'SUPABASE_SERVICE_ROLE_KEY'].some((name) => Object.hasOwn(environment, name)))
      }
    })
    assert.equal(exposed.mainCredentials, false, 'privileged configuration must never cross the preload bridge')
    assert.equal(exposed.genericBridge, false, 'renderer capabilities belong to the explicit typed API')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('disabled staff lose protected reads and writes despite their previous valid token', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    const users = await desktop.page.evaluate(() => window.api.users.list('caller-controlled-label'))
    assert.equal(users.find((user) => user.id === session.userId)?.isAdmin, false, 'ordinary signed-in staff retain the existing account-management policy')
    const disabled = await desktop.page.evaluate(({ token, userId }) => window.api.users.setDisabled(token, userId, true), session)
    assert.equal(disabled.disabled, true)
    const rejected = await desktop.page.evaluate(async () => {
      const results: string[] = []
      for (const action of [() => window.api.items.list(), () => window.api.items.create({ category: 'Test', name: 'Must not save', initialStock: 0 })]) {
        try { await action(); results.push('allowed') }
        catch (error) { results.push(error instanceof Error ? error.message : String(error)) }
      }
      return results
    })
    for (const result of rejected) assert.match(result, /Not authorized/, 'disabled sessions cannot access inventory')
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), false)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('sign-out cannot be undone by an earlier verification response arriving late', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    // Delay only delivery of a real provider response. No application action or decision is stubbed.
    delayed = await delayProviderVerification(desktop)
    const verifying = desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token)
    try {
      await delayed.waitUntilReceived()
      await desktop.page.evaluate(() => window.api.auth.clearSession())
    } finally {
      await delayed.release()
    }
    assert.equal(await verifying, false, 'verification started before sign-out cannot restore desktop authority')
    const rejected = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(rejected, /Not authorized/)
  } catch (error) { throw desktop.redact(error) } finally {
    try { await delayed?.restore() } finally { await desktop.cleanup() }
  }
})

test('only the registered app document can authorize a sender with a real staff token', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    const untrustedFile = join(desktop.profile, 'untrusted.html')
    writeFileSync(untrustedFile, '<!doctype html><title>Untrusted test document</title>')
    const appPath = await desktop.electron.evaluate(({ app }) => app.getAppPath())
    const opened = desktop.electron.waitForEvent('window')
    await desktop.electron.evaluate(async ({ BrowserWindow }, paths) => {
      const peer = new BrowserWindow({ show: false, webPreferences: { preload: paths.preload, contextIsolation: true, nodeIntegration: false, sandbox: false } })
      await peer.loadFile(paths.document)
    }, { document: untrustedFile, preload: join(appPath, 'out/preload/index.js') })
    const peer = await opened
    const impersonation = await peer.evaluate(async (token) => {
      try { return await window.api.auth.verifySession(token) ? 'accepted' : 'rejected token' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    }, session.token)
    assert.match(impersonation, /Not authorized/, 'an unregistered Electron window cannot bind a real token')
    const peerRead = await peer.evaluate(async (token) => {
      try { await window.api.users.list(token); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    }, session.token)
    assert.match(peerRead, /Not authorized/, 'caller-controlled identity cannot impersonate the registered window')
    await peer.close()
    assert.deepEqual(await desktop.page.evaluate(() => window.api.items.list()), [], 'the registered window remains authorized')
    await desktop.page.goto(pathToFileURL(untrustedFile).href)
    const navigated = await desktop.page.evaluate(async (token) => {
      try { return await window.api.auth.verifySession(token) ? 'accepted' : 'rejected token' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    }, session.token)
    assert.match(navigated, /Not authorized/, 'the registered webContents cannot authorize a different document')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('a forged identity token cannot replace a verified staff session', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    const claims = session.token.split('.')[1]
    const forged = `eyJhbGciOiJIUzI1NiJ9.${claims}.invalid-signature`
    desktop.protectSecret(forged)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), forged), false, 'the real provider must reject an unsigned caller identity')
    await assertProtectedOperationsDenied(desktop)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('signed-in staff attach a real photo and export and reimport their project workbook', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  const environment = loadTestEnvironment()
  let photo: { reference: string; ownership: ReturnType<typeof recordFixture> } | undefined
  try {
    await signInDesktop(desktop)
    const source = join(desktop.profile, 'authorized-photo.png')
    writeFileSync(source, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'))
    const imported = await desktop.page.evaluate((path) => window.api.photos.import(path), source)
    photo = { reference: imported.reference, ownership: recordFixture({ kind: 'photo', id: imported.reference, projectRef: environment.DIGINEXT_TEST_PROJECT_REF }) }
    const dataUrl = await desktop.page.evaluate((reference) => window.api.photos.read(reference), photo.reference)
    assert.match(dataUrl ?? '', /^data:image\/png;base64,/, 'real Storage photo is readable through authenticated IPC')
    const project = await desktop.page.evaluate(() => window.api.projects.create({ name: 'Authorized photo site', location: null, updatedBy: null, lastUpdatedDate: null }))
    const item = await desktop.page.evaluate(() => window.api.items.create({ category: 'Safety', name: 'Photographed harness', initialStock: 1 }))
    const unit = await desktop.page.evaluate(({ itemId, projectId, reference }) => window.api.itemUnits.create({ itemId, serialId: 'AUTH-PHOTO-1', assignedProjectId: projectId, auditDate: '2026-11-05', remarks: 'Original condition', status: 'In Use', photoEvidenceRef: reference, photoRefs: [reference] }), { itemId: item.id, projectId: project.id, reference: photo.reference })
    assert.deepEqual(unit.photoRefs, [photo.reference])
    const exported = await desktop.page.evaluate((id) => window.api.excel.exportProject(id), project.id)
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.readFile(exported.filePath)
    assert.equal(workbook.worksheets.reduce((count, sheet) => count + sheet.getImages().length, 0), 2, 'the exported workbook contains the logo and attached unit photo across its sheets')
    assert.ok(workbook.worksheets.some((sheet) => sheet.name.startsWith('images ') && sheet.getImages().length === 1), 'the unit photo appears on an evidence sheet')
    const summary = await desktop.page.evaluate(({ path, id }) => window.api.excel.importProject(path, id, true), { path: exported.filePath, id: project.id })
    assert.equal(summary?.projectId, project.id)
    assert.equal(summary?.unitsUpdated, 1, 'the real import reconciles the existing project unit')
    const persisted = await desktop.page.evaluate((projectId) => window.api.itemUnits.list({ projectId }), project.id)
    assert.equal(persisted[0].serialId, 'AUTH-PHOTO-1')
    assert.deepEqual(persisted[0].photoRefs, [photo.reference])
    const removed = await desktop.page.evaluate((unit) => window.api.itemUnits.update(unit.id, {
      itemId: unit.itemId, serialId: unit.serialId, assignedProjectId: unit.assignedProjectId,
      auditDate: unit.auditDate, remarks: unit.remarks, status: unit.status, photoEvidenceRef: null, photoRefs: []
    }), persisted[0])
    assert.deepEqual(removed.photoRefs, [])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), photo.reference), null,
      'unit gallery removal must preserve managed photo cleanup through the service')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (photo) {
        await removeTestPhoto(photo.reference)
        photo.ownership.forget()
      }
    } finally { await desktop.cleanup() }
  }
})

test('a provider-revoked session cannot continue using or rebind its unexpired token', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    const environment = loadTestEnvironment()
    const revoked = await fetch(`${environment.SUPABASE_URL}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: environment.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${session.token}` } })
    assert.equal(revoked.ok, true, 'the real provider acknowledges revocation of this owned session')
    const result = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(result, /Not authorized/, 'a revoked session cannot keep using an unexpired access token')
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), false, 'the revoked token cannot be rebound')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('sign-out cancels a protected write still awaiting provider verification', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    delayed = await delayProviderVerification(desktop)
    const writing = desktop.page.evaluate(async () => {
      try { await window.api.items.create({ category: 'Test', name: 'Cancelled save', initialStock: 0 }); return 'allowed' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    try {
      await delayed.waitUntilReceived()
      await desktop.page.evaluate(() => window.api.auth.clearSession())
    } finally {
      await delayed.release()
    }
    assert.match(await writing, /Not authorized/, 'sign-out before authorization completes must prevent the write')
    const { signInTestAccount } = await import('../support/authAccount')
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.items.list()), [], 'no cancelled save was persisted')
  } catch (error) { throw desktop.redact(error) } finally {
    try { await delayed?.restore() } finally { await desktop.cleanup() }
  }
})
