import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'

test('native dashboard reads its real inventory through the authenticated HTTP service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Service harness', initialStock: 2 })
      const project = await window.api.projects.create({ name: 'Service Site', location: null, updatedBy: null, lastUpdatedDate: null })
      for (const [serialId, assignedProjectId] of [['SERVICE-001', project.id], ['SERVICE-002', null]] as const) {
        await window.api.itemUnits.create({ itemId: item.id, serialId, assignedProjectId,
          auditDate: null, remarks: null, status: assignedProjectId ? 'In Use' : 'Available', photoEvidenceRef: null })
      }
    })
    await desktop.page.reload()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Service harness' })).toBeVisible({ timeout: 30_000 })
    const result = await desktop.page.evaluate(() => window.api.dashboard.rollup())
    assert.equal(result.rows[0].name, 'Service harness')
    assert.equal(result.rows[0].totalUnits, 2)
    assert.equal(result.rows[0].available, 1)
    assert.equal(result.rows[0].countsByProjectId[result.projects[0].id], 1)
    assert.ok(desktop.service.requests.some((request) => request.path === '/v1/dashboard' && request.bearer),
      'native dashboard must use the authenticated HTTP service')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false,
      'desktop requests must not forward privileged configuration')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native dashboard rejects invalid dashboard data from a real service query', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Unexpected legacy data', initialStock: 2 }))
    // An owned legacy schema with the wrong column type produces real malformed
    // data through the unchanged service action; no HTTP/action stub is used.
    await desktop.database.db.exec('ALTER TABLE items ALTER COLUMN initial_stock DROP DEFAULT')
    await desktop.database.db.exec('ALTER TABLE items ALTER COLUMN initial_stock TYPE TEXT USING initial_stock::text')
    const result = await desktop.page.evaluate(async () => {
      try { return { data: await window.api.dashboard.rollup(), error: null } }
      catch (error) { return { data: null, error: error instanceof Error ? error.message : String(error) } }
    })
    assert.equal(result.data, null, 'invalid service data must be rejected before reporting dashboard success')
    assert.match(result.error ?? '', /invalid dashboard/)
    await desktop.page.reload()
    await expect(desktop.page.getByRole('alert')).toContainText('invalid dashboard', { timeout: 30_000 })
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native disposable dashboard refuses an off-loopback service before sending a session', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ serviceUrl: 'https://unroutable-service.invalid' })
  try {
    // Observe/block only an unexpected transport attempt to a reserved .invalid
    // target. Real provider requests still use the real transport unchanged.
    await desktop.electron.evaluate(() => {
      const original = globalThis.fetch
      Reflect.set(globalThis, '__diginextUnexpectedServiceRequests', 0)
      globalThis.fetch = async (input, init) => {
        if (String(input).includes('unroutable-service.invalid')) {
          Reflect.set(globalThis, '__diginextUnexpectedServiceRequests', Reflect.get(globalThis, '__diginextUnexpectedServiceRequests') + 1)
          throw new Error('Test transport prohibited an unsafe service request.')
        }
        return original(input, init)
      }
    })
    await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'a disposable desktop must reject unsafe service configuration')
      .toContainText('Inventory service address is invalid', { timeout: 30_000 })
    assert.equal(await desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextUnexpectedServiceRequests')), 0,
      'a disposable desktop must refuse remote service requests before sending a staff token')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native dashboard and catalogue report a stopped service without a database fallback', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.service.cleanup()
    const failed = await desktop.page.evaluate(async () => {
      try { return { data: await window.api.dashboard.rollup(), error: null } }
      catch (error) { return { data: null, error: error instanceof Error ? error.message : String(error) } }
    })
    assert.equal(failed.data, null, 'an unreachable service must not become successful empty inventory')
    assert.match(failed.error ?? '', /Inventory service is unavailable/)
    await desktop.page.reload()
    await expect(desktop.page.getByRole('alert')).toContainText('Inventory service is unavailable', { timeout: 30_000 })
    const write = await desktop.page.evaluate(async () => {
      try { await window.api.items.create({ category: 'Test', name: 'Unavailable service item', initialStock: 0 }); return 'saved' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(write, /Inventory service is unavailable/, 'catalogue writes must not fall back to the desktop database')
    const recovery = await startTestService(desktop.database.db)
    try {
      const { token } = await signInTestAccount(desktop.email, desktop.password)
      desktop.protectSecret(token)
      const response = await fetch(`${recovery.url}/v1/items`, { headers: { Authorization: `Bearer ${token}` } })
      assert.equal(response.status, 200)
      assert.deepEqual(await response.json(), [], 'an unavailable service must not persist a fallback catalogue write')
    } finally { await recovery.cleanup() }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native dashboard explains identity rejection at the service boundary', { timeout: 180_000 }, async () => {
  // Real service with deliberately invalid upstream public configuration: main's
  // real staff verification succeeds, while the independent service rejects it.
  const desktop = await launchTestDesktop({ serviceAuthKey: 'synthetic-invalid-public-key' })
  try {
    await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'service identity rejection must give sign-in guidance')
      .toContainText('Sign out and sign in again', { timeout: 30_000 })
    const result = await desktop.page.evaluate(async () => {
      try { return { data: await window.api.dashboard.rollup(), error: null } }
      catch (error) { return { data: null, error: error instanceof Error ? error.message : String(error) } }
    })
    assert.equal(result.data, null, 'service identity rejection must never be a successful load')
    assert.match(result.error ?? '', /Sign out and sign in again/)
    assert.equal(desktop.service.requests.some((request) => request.bearer), true)
    const catalogue = await desktop.page.evaluate(async () => {
      try { await window.api.items.list(); return 'loaded' }
      catch (error) { return error instanceof Error ? error.message : String(error) }
    })
    assert.match(catalogue, /Sign out and sign in again/, 'catalogue reads must retain independent service verification')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native dashboard reports a failed service read and retries without false empty inventory', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Recovered service harness', initialStock: 0 }))
    // This column is used by the rollup, not the unit drill-down query.
    // Break only this run's real service query, without replacing the application action.
    await desktop.database.db.exec('ALTER TABLE projects RENAME COLUMN status TO unavailable_status')
    const failed = await desktop.page.evaluate(async () => {
      try { return { data: await window.api.dashboard.rollup(), error: null } }
      catch (error) { return { data: null, error: error instanceof Error ? error.message : String(error) } }
    })
    assert.equal(failed.data, null, 'a failed service response must not become a successful empty dashboard')
    assert.match(failed.error ?? '', /Inventory service is unavailable/)
    assert.doesNotMatch(failed.error ?? '', /unavailable_status|SELECT|column .* does not exist/)
    await desktop.page.reload()
    await expect(desktop.page.getByRole('alert'), 'a service failure must show an actionable error instead of loading forever')
      .toContainText('Inventory service is unavailable', { timeout: 30_000 })
    await expect(desktop.page.getByRole('alert'), 'staff errors must omit the internal Electron method prefix')
      .not.toContainText('dashboard:rollup')
    await expect(desktop.page.getByText('No items match these filters', { exact: true })).toHaveCount(0)
    await desktop.database.db.exec('ALTER TABLE projects RENAME COLUMN unavailable_status TO status')
    await desktop.page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Recovered service harness' })).toBeVisible()
    await expect(desktop.page.getByRole('alert'), 'successful retry must clear the previous service error').toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
