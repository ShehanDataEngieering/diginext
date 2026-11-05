import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native vehicle assignment records actual date km and person in both views and survives restart', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      await window.api.projects.create({ name: 'Stockholm site', location: null, updatedBy: null, lastUpdatedDate: null })
      await window.api.vehicles.create({ registrationNumber: 'STAY 15', vehicleType: 'Van', owner: 'Diginext' })
    })
    let page = desktop.page
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'STAY 15', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'STAY 15', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Assign to project', exact: true }), 'vehicle detail must offer a real project assignment').toBeVisible()
    await page.getByRole('button', { name: 'Assign to project', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Vehicle movement', exact: true })
    await form.getByLabel('Destination project', { exact: true }).selectOption({ label: 'Stockholm site' })
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-02')
    await form.getByLabel('Event order', { exact: true }).fill('1')
    await form.getByLabel('Displayed odometer (km)', { exact: true }).fill('12345.67')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Site coordinator')
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByText('Current project: Stockholm site', { exact: true })).toBeVisible()
    const history = page.getByRole('region', { name: 'Project stays', exact: true })
    await expect(history).toContainText('2026-11-02')
    await expect(history).toContainText('12345.67 km')
    await expect(history).toContainText('Site coordinator')
    await expect(history).toContainText('Project Days')
    await page.getByRole('button', { name: /^Projects/ }).click()
    await page.getByRole('button', { name: 'Vehicles at Stockholm site', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Project vehicles', exact: true })).toContainText('STAY 15')
    page = await desktop.restart()
    await expect(page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'STAY 15', exact: true }).click()
    await expect(page.getByText('Current project: Stockholm site', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Project stays', exact: true })).toContainText('12345.67 km')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native transfer return correction and unknown-day labels preserve visible audit history', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Legacy site', location: null, updatedBy: null, lastUpdatedDate: null })
      const v = await window.api.vehicles.create({ registrationNumber: 'LEGACY 15', vehicleType: 'Van', owner: 'Diginext' })
      await window.api.vehicles.move(v.id, { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: a.id,
        eventDate: null, eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Legacy coordinator' }, reason: 'Start date unavailable in legacy records' })
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'LEGACY 15', exact: true }).click()
    const history = page.getByRole('region', { name: 'Project stays', exact: true })
    await expect(history).toContainText('Start date unknown')
    await expect(history).toContainText('Unknown days')
    await expect(history).toContainText('Incomplete')
    await expect(page.getByRole('button', { name: 'Correct movement', exact: true }), 'native history must offer audited corrections').toBeVisible()
    await page.getByRole('button', { name: 'Transfer or return', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Vehicle movement', exact: true })
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Displayed odometer (km)', { exact: true }).fill('90')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Returning person')
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form.getByRole('alert'), 'lower km must show required reason before saving').toContainText('requires a reason')
    await expect(form.getByLabel('Displayed odometer (km)', { exact: true })).toHaveValue('90')
    await form.getByLabel('Reason (required for a lower reading)', { exact: true }).fill('Meter replacement')
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByText('Current project: Available', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Correct movement', exact: true }).first().click()
    const correction = page.getByRole('dialog', { name: 'Audited correction', exact: true })
    await correction.getByLabel('Event date', { exact: true }).fill('2026-11-02')
    await correction.getByLabel('Correction reason', { exact: true }).fill('Recovered original arrival record')
    await correction.getByRole('button', { name: 'Save correction', exact: true }).click()
    await expect(correction).not.toBeVisible()
    await expect(history).toContainText('1 Project Days')
    await page.getByText('Original records and corrections', { exact: true }).click()
    await expect(history).toContainText('Recovered original arrival record')
    await expect(history).toContainText('Start date unknown')
    await expect(history).toContainText('Meter replacement')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native account transfer retains failed form retries persistence and protects all stay IPC operations', { timeout: 240_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    const denied = async () => {
      const results = await desktop.page.evaluate(async () => {
        const input = { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: 1, eventDate: '2026-11-02', eventOrder: 1, odometerKm: '1', assignedBy: { kind: 'name' as const, name: 'Denied' }, reason: '' }
        const operations = [() => window.api.vehicles.history(1), () => window.api.vehicles.byProject(1), () => window.api.vehicles.move(1, input),
          () => window.api.vehicles.correct(1, { requestId: crypto.randomUUID(), expectedRevision: 0, movementId: 1, replacement: null, reason: 'Denied' })]
        return Promise.all(operations.map(async (op) => { try { await op(); return 'allowed' } catch (e) { return String(e) } }))
      })
      for (const result of results) assert.match(result, /Not authorized/, 'each stay IPC operation must require trusted desktop session')
    }
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await denied()
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Transfer A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Transfer B', location: null, updatedBy: null, lastUpdatedDate: null })
      const v = await window.api.vehicles.create({ registrationNumber: 'TRANSFER 15', vehicleType: 'Van', owner: 'Diginext' })
      await window.api.vehicles.move(v.id, { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: a.id, eventDate: '2026-11-02', eventOrder: 1, odometerKm: '10', assignedBy: { kind: 'name', name: 'Original person' }, reason: '' })
      return { a, b, v }
    })
    await desktop.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await desktop.page.getByRole('button', { name: 'TRANSFER 15', exact: true }).click()
    await desktop.page.getByRole('button', { name: 'Transfer or return', exact: true }).click()
    const form = desktop.page.getByRole('dialog', { name: 'Vehicle movement', exact: true })
    await form.getByLabel('Destination project', { exact: true }).selectOption(String(fixture.b.id))
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Displayed odometer (km)', { exact: true }).fill('20')
    await form.getByLabel('Assigned By', { exact: true }).selectOption('account')
    await form.getByLabel('Assigned by account', { exact: true }).selectOption({ label: desktop.email })
    await desktop.database.db.exec("ALTER TABLE vehicle_movements ADD CONSTRAINT controlled_native_failure CHECK (odometer_km <> '20')")
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form.getByRole('alert'), 'failed move must stay visibly unsuccessful').toContainText('Inventory service is unavailable')
    await expect(form.getByLabel('Displayed odometer (km)', { exact: true }), 'failed move must retain displayed reading').toHaveValue('20')
    await expect(desktop.page.getByText('Current project: Transfer A', { exact: true })).toBeVisible()
    await desktop.database.db.exec('ALTER TABLE vehicle_movements DROP CONSTRAINT controlled_native_failure')
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(desktop.page.getByText('Current project: Transfer B', { exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('region', { name: 'Project stays', exact: true })).toContainText('1 Project Days')
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    await desktop.page.getByRole('button', { name: 'Vehicles at Transfer A', exact: true }).click()
    const project = desktop.page.getByRole('region', { name: 'Project vehicles', exact: true })
    await expect(project).toContainText('No vehicles currently assigned.')
    await expect(project).toContainText('TRANSFER 15')
    await expect(project).toContainText('20 km')
    await desktop.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await denied()
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native delayed history refresh cannot replace a confirmed movement with an older snapshot', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Refresh A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Refresh B', location: null, updatedBy: null, lastUpdatedDate: null })
      const v = await window.api.vehicles.create({ registrationNumber: 'REFRESH 15', vehicleType: 'Van', owner: 'Diginext' })
      await window.api.vehicles.move(v.id, { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: a.id, eventDate: '2026-11-02', eventOrder: 1, odometerKm: '10', assignedBy: { kind: 'name', name: 'First person' }, reason: '' })
      return { a, b, v }
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'REFRESH 15', exact: true }).click()
    await expect(page.getByText('Current project: Refresh A', { exact: true })).toBeVisible()
    await desktop.electron.evaluate((_electron, id) => {
      const original = globalThis.fetch
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      const state = { original, release, received: false, captured: false }
      Reflect.set(globalThis, '__ticket15DelayedHistory', state)
      globalThis.fetch = async (input, init) => {
        const capture = String(input).endsWith(`/v1/vehicles/${id}/history`) && !state.captured
        if (capture) state.captured = true
        const response = await original(input, init)
        if (capture) { state.received = true; await held }
        return response
      }
    }, fixture.v.id)
    await page.getByRole('button', { name: 'Refresh vehicle history', exact: true }).click()
    await expect.poll(() => desktop.electron.evaluate(() => Reflect.get(globalThis, '__ticket15DelayedHistory').received)).toBe(true)
    await page.getByRole('button', { name: 'Transfer or return', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Vehicle movement', exact: true })
    await form.getByLabel('Destination project', { exact: true }).selectOption(String(fixture.b.id))
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Displayed odometer (km)', { exact: true }).fill('20')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Second person')
    await form.getByRole('button', { name: 'Save movement', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByText('Current project: Refresh B', { exact: true })).toBeVisible()
    await desktop.electron.evaluate(() => Reflect.get(globalThis, '__ticket15DelayedHistory').release())
    // A subsequent complete public round trip also lets the released IPC response reach React.
    const saved = await page.evaluate((id) => window.api.vehicles.history(id), fixture.v.id)
    assert.equal(saved.currentProjectId, fixture.b.id)
    await expect(page.getByText('Current project: Refresh B', { exact: true }), 'late refresh must not replace confirmed current project').toBeVisible()
    await expect(page.getByRole('region', { name: 'Project stays', exact: true }), 'late refresh must retain confirmed readings').toContainText('20 km')
  } catch (error) { throw desktop.redact(error) } finally {
    try { await desktop.electron.evaluate(() => { const s = Reflect.get(globalThis, '__ticket15DelayedHistory'); if (s) { s.release(); globalThis.fetch = s.original }; Reflect.deleteProperty(globalThis, '__ticket15DelayedHistory') }) }
    finally { await desktop.cleanup() }
  }
})
