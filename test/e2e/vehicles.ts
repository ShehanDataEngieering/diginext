import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { signInTestAccount } from '../support/authAccount'

type TestDesktop = Awaited<ReturnType<typeof launchTestDesktop>>
const van = { registrationNumber: 'AB 12 345', vehicleType: 'Van', owner: 'Diginext' }

async function assertVehicleOperationsDenied(desktop: TestDesktop): Promise<void> {
  const results = await desktop.page.evaluate(async () => {
    const operations = [
      ['list', () => window.api.vehicles.list()],
      ['create', () => window.api.vehicles.create({ registrationNumber: 'DENIED', vehicleType: 'Van', owner: 'Unauthorized caller' })],
      ['get', () => window.api.vehicles.get(2147483647)]
    ] as const
    const results: { name: string; result: string }[] = []
    for (const [name, operation] of operations) {
      try { await operation(); results.push({ name, result: 'allowed' }) }
      catch (error) { results.push({ name, result: error instanceof Error ? error.message : String(error) }) }
    }
    return results
  })
  for (const { name, result } of results) assert.match(result,
    /Not authorized — a valid session in the trusted app window is required\./,
    `vehicle ${name} must reject at the main session boundary`)
}

test('native Vehicles register saves and selects the right record across a full restart', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    let page = desktop.page
    const vehicles = page.getByRole('button', { name: 'Vehicles', exact: true })
    await expect(vehicles, 'Vehicles navigation must be available above Settings').toBeVisible()
    assert.deepEqual(await page.getByRole('button', { name: /^(Vehicles|Settings)$/ }).allTextContents(), ['Vehicles', 'Settings'])
    await vehicles.click()
    await expect(page.getByText('No vehicles yet', { exact: true })).toBeVisible()
    for (const vehicle of [
      { registration: 'AB 12 345', type: 'Van', owner: 'Diginext' },
      { registration: 'CD 67 890', type: 'Truck', owner: 'Demo rental company' }
    ]) {
      await page.getByRole('button', { name: 'Add vehicle', exact: true }).first().click()
      const form = page.getByRole('dialog')
      await form.getByLabel('Registration number', { exact: true }).fill(vehicle.registration)
      await form.getByLabel('Vehicle type', { exact: true }).fill(vehicle.type)
      await form.getByLabel('Owner', { exact: true }).fill(vehicle.owner)
      await form.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(form).not.toBeVisible()
      await expect(page.getByRole('heading', { name: vehicle.registration, exact: true }), 'creating a vehicle must open its saved registration').toBeVisible()
      await expect(page.getByText(vehicle.owner, { exact: true }), 'vehicle details must retain the saved owner').toBeVisible()
      await page.getByRole('button', { name: 'Back to vehicles', exact: true }).click()
    }
    await page.getByRole('button', { name: 'AB 12 345', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'AB 12 345', exact: true }), 'selecting a vehicle must open that saved vehicle').toBeVisible()
    await expect(page.getByText('Diginext', { exact: true })).toBeVisible()
    await expect(page.getByText('Van', { exact: true }), 'vehicle details must retain the saved type').toBeVisible()
    await expect(page.getByText('Project assignment and history are not available yet.', { exact: true })).toBeVisible()
    for (const text of ['Mileage will appear with vehicle project handovers.', 'Maintenance records are not available yet.',
      'Insurance records are not available yet.', 'Inspection deadlines are not available yet.']) {
      await expect(page.getByText(text, { exact: true }), 'future vehicle sections must explain that records are unavailable').toBeVisible()
    }
    page = await desktop.restart()
    await expect(page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'AB 12 345', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'AB 12 345', exact: true })).toBeVisible()
    await expect(page.getByText('Diginext', { exact: true }), 'vehicle owner must survive restarting the actual desktop').toBeVisible()
    assert.ok(desktop.service.requests.some((request) => request.method === 'POST' && request.path === '/v1/vehicles' && request.bearer),
      'vehicle creation must cross the independently authenticated service')
    assert.ok(desktop.service.requests.some((request) => request.method === 'GET' && /^\/v1\/vehicles\/[1-9]\d*$/.test(request.path) && request.bearer),
      'vehicle detail must load the selected record through the service')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native vehicle failed save retains the form and retries the same input once persistence recovers', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.database.db.exec("ALTER TABLE vehicles ADD CONSTRAINT controlled_vehicle_save CHECK (owner <> 'Controlled failure')")
    await desktop.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await expect(desktop.page.getByText('No vehicles yet', { exact: true })).toBeVisible()
    await desktop.page.getByRole('button', { name: 'Add vehicle', exact: true }).click()
    const form = desktop.page.getByRole('dialog', { name: 'Add vehicle', exact: true })
    await form.getByLabel('Registration number', { exact: true }).fill('RETRY 42')
    await form.getByLabel('Vehicle type', { exact: true }).fill('Electric van')
    await form.getByLabel('Owner', { exact: true }).fill('Controlled failure')
    await form.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(form.getByRole('alert'), 'a rejected vehicle save must show an actionable error').toContainText('Inventory service is unavailable')
    await expect(form, 'a rejected vehicle save must retain the form').toBeVisible()
    await expect(form.getByRole('alert')).not.toContainText('vehicles:create')
    await expect(form.getByRole('alert')).not.toContainText('controlled_vehicle_save')
    await expect(form.getByLabel('Registration number', { exact: true }), 'a rejected vehicle save must retain the entered registration').toHaveValue('RETRY 42')
    await expect(form.getByLabel('Vehicle type', { exact: true })).toHaveValue('Electric van')
    await expect(form.getByLabel('Owner', { exact: true })).toHaveValue('Controlled failure')
    await expect(desktop.page.getByRole('heading', { name: 'RETRY 42', exact: true })).toHaveCount(0)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.vehicles.list()), [], 'a rejected vehicle save must persist no fictional record')
    await desktop.database.db.exec('ALTER TABLE vehicles DROP CONSTRAINT controlled_vehicle_save')
    await form.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(form, 'a recovered vehicle save must finish the original form').not.toBeVisible()
    await expect(desktop.page.getByRole('heading', { name: 'RETRY 42', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('alert'), 'a recovered vehicle save must clear the previous error').toHaveCount(0)
    const saved = await desktop.page.evaluate(() => window.api.vehicles.list())
    assert.equal(saved.length, 1, 'retry must create exactly one saved vehicle')
    assert.deepEqual(saved[0], { id: saved[0].id, registrationNumber: 'RETRY 42', vehicleType: 'Electric van', owner: 'Controlled failure' })
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native vehicle list read error retries into the real saved register without false empty success', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate((input) => window.api.vehicles.create(input), van)
    await desktop.database.db.exec('ALTER TABLE vehicles RENAME TO controlled_unavailable_vehicles')
    await desktop.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'a vehicle list failure must show an actionable error').toContainText('Inventory service is unavailable')
    await expect(desktop.page.getByRole('alert')).not.toContainText('vehicles:list')
    await expect(desktop.page.getByRole('alert')).not.toContainText('controlled_unavailable_vehicles')
    await expect(desktop.page.getByText('No vehicles yet', { exact: true }), 'a failed vehicle list must not become empty success').toHaveCount(0)
    await desktop.database.db.exec('ALTER TABLE controlled_unavailable_vehicles RENAME TO vehicles')
    await desktop.page.getByRole('button', { name: 'Retry vehicles', exact: true }).click()
    await expect(desktop.page.getByRole('row').filter({ hasText: van.registrationNumber }), 'retry must recover the saved vehicle list').toContainText(van.owner)
    await expect(desktop.page.getByRole('alert'), 'successful vehicle list retry must clear the old error').toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native vehicle detail read error retries the selected record without replacing it', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async (input) => {
      await window.api.vehicles.create({ registrationNumber: 'AA 0001', vehicleType: 'Truck', owner: 'Other owner' })
      await window.api.vehicles.create(input)
    }, van)
    await desktop.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    const selected = desktop.page.getByRole('button', { name: van.registrationNumber, exact: true })
    await expect(selected).toBeVisible()
    await desktop.database.db.exec('ALTER TABLE vehicles RENAME TO controlled_unavailable_vehicles')
    await selected.click()
    await expect(desktop.page.getByRole('alert'), 'a vehicle detail failure must show an actionable error').toContainText('Inventory service is unavailable')
    await expect(desktop.page.getByRole('alert')).not.toContainText('vehicles:get')
    await expect(desktop.page.getByRole('heading', { name: van.registrationNumber, exact: true })).toHaveCount(0)
    await desktop.database.db.exec('ALTER TABLE controlled_unavailable_vehicles RENAME TO vehicles')
    await desktop.page.getByRole('button', { name: 'Retry vehicle', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: van.registrationNumber, exact: true }), 'detail retry must recover the selected vehicle').toBeVisible()
    await expect(desktop.page.getByText(van.owner, { exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('alert'), 'successful vehicle detail retry must clear the old error').toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native vehicle operations deny before sign-in and after sign-out and preserve records for a new session', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await assertVehicleOperationsDenied(desktop)
    assert.equal(desktop.service.requests.some((request) => request.path.startsWith('/v1/vehicles')), false,
      'anonymous vehicle calls must not reach the service')
    await signInDesktop(desktop)
    const saved = await desktop.page.evaluate((input) => window.api.vehicles.create(input), van)
    await desktop.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    const before = desktop.service.requests.filter((request) => request.path.startsWith('/v1/vehicles')).length
    await assertVehicleOperationsDenied(desktop)
    assert.equal(desktop.service.requests.filter((request) => request.path.startsWith('/v1/vehicles')).length, before,
      'signed-out vehicle calls must not reach the service')
    await signInDesktop(desktop)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.vehicles.list()), [saved],
      'denied saves must leave the saved register intact in a new session')
    await desktop.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await desktop.page.getByRole('button', { name: van.registrationNumber, exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: van.registrationNumber, exact: true })).toBeVisible()
    await expect(desktop.page.getByText(van.owner, { exact: true })).toBeVisible()
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native vehicle operations deny an expired desktop session before any service request', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true)
    const before = desktop.service.requests.filter((request) => request.path.startsWith('/v1/vehicles')).length
    await desktop.electron.evaluate((_electron, now) => {
      Reflect.set(globalThis, '__diginextVehicleRestoreClock', Date.now)
      Date.now = () => now
    }, (session.expiresAt + 1) * 1000)
    await assertVehicleOperationsDenied(desktop)
    assert.equal(desktop.service.requests.filter((request) => request.path.startsWith('/v1/vehicles')).length, before,
      'expired vehicle calls must not reach the service')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      await desktop.electron.evaluate(() => {
        const original = Reflect.get(globalThis, '__diginextVehicleRestoreClock')
        if (original) Date.now = original
        Reflect.deleteProperty(globalThis, '__diginextVehicleRestoreClock')
      })
    } finally { await desktop.cleanup() }
  }
})

test('native vehicle operations retain independent service identity verification', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ serviceAuthKey: 'synthetic-invalid-public-key' })
  try {
    await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(desktop.page.getByRole('alert')).toContainText('Sign out and sign in again', { timeout: 30_000 })
    const results = await desktop.page.evaluate(async (input) => {
      const results: { name: string; result: string }[] = []
      for (const [name, operation] of [['list', () => window.api.vehicles.list()],
        ['create', () => window.api.vehicles.create(input)], ['get', () => window.api.vehicles.get(2147483647)]] as const) {
        try { await operation(); results.push({ name, result: 'allowed' }) }
        catch (error) { results.push({ name, result: error instanceof Error ? error.message : String(error) }) }
      }
      return results
    }, van)
    for (const { name, result } of results) assert.match(result, /Sign out and sign in again/,
      `vehicle ${name} must retain independent service identity verification`)
    for (const method of ['POST', 'GET']) assert.ok(desktop.service.requests.some((request) => request.path.startsWith('/v1/vehicles') && request.method === method && request.bearer),
      'vehicle denial must come from the real independently authenticated service')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
