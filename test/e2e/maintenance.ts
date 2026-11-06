import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native maintenance records a VAT-inclusive SEK bill on the selected vehicle', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const page = desktop.page
    await page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await page.getByRole('button', { name: 'Add vehicle', exact: true }).click()
    const vehicle = page.getByRole('dialog')
    await vehicle.getByLabel('Registration number', { exact: true }).fill('BILL 17')
    await vehicle.getByLabel('Vehicle type', { exact: true }).fill('Van')
    await vehicle.getByLabel('Owner', { exact: true }).fill('Diginext')
    await vehicle.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'BILL 17', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add maintenance bill', exact: true }), 'missing capability: vehicle detail must offer maintenance entry').toBeVisible()
    await page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Add maintenance bill', exact: true })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-12-31')
    await form.getByLabel('Description', { exact: true }).fill('Annual service')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('1250')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 1250.00')
    await expect(page.getByTestId('maintenance-year-2025')).toHaveText('2025 maintenance including VAT: SEK 1250.00')
    await expect(page.getByRole('row').filter({ hasText: 'Annual service' })).toContainText('2025-12-31')
    await page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-01-01')
    await form.getByLabel('Description', { exact: true }).fill('Repair')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('750')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByTestId('maintenance-lifetime'), 'both native VAT inclusive bills must total SEK 2000').toHaveText('Lifetime maintenance including VAT: SEK 2000.00')
    await expect(page.getByTestId('maintenance-year-2025')).toHaveText('2025 maintenance including VAT: SEK 2000.00')
    assert.ok(desktop.service.requests.some(r => r.method === 'POST' && /\/maintenance$/.test(r.path) && r.bearer), 'bill must cross authenticated HTTP')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native maintenance edits retain original and prior facts and failure inputs through retry and restart', { timeout: 180_000 }, async () => {
  const d = await launchTestDesktop()
  try {
    await signInDesktop(d)
    const v = await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'EDIT17', vehicleType: 'Van', owner: 'Diginext' }))
    await d.page.evaluate(id => window.api.maintenance.create(id, { requestId: crypto.randomUUID(), maintenanceDate: '2025-01-01', description: 'Original', invoiceTotal: '1250', currency: 'SEK' }), v.id)
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'EDIT17', exact: true }).click()
    await expect(d.page.getByRole('button', { name: 'Edit bill', exact: true }), 'bill correction must be available with audit history').toBeVisible()
    await d.page.getByRole('button', { name: 'Edit bill', exact: true }).click()
    let form = d.page.getByRole('dialog', { name: 'Edit maintenance bill' })
    await form.getByLabel('Description', { exact: true }).fill('First correction')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('750')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form.getByRole('alert'), 'missing correction reason must refuse the edit').toContainText('reason')
    await form.getByLabel('Correction reason', { exact: true }).fill('Invoice checked')
    await d.database.db.exec("ALTER TABLE maintenance_bill_edits ADD CONSTRAINT controlled_edit CHECK (reason <> 'Invoice checked')")
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form.getByRole('alert'), 'real edit failure must remain actionable').toContainText('Inventory service is unavailable')
    await expect(form.getByLabel('Description', { exact: true })).toHaveValue('First correction')
    await expect(form.getByLabel('Correction reason', { exact: true })).toHaveValue('Invoice checked')
    const failed = await d.page.evaluate(id => window.api.maintenance.history(id), v.id)
    assert.equal(failed.bills[0].description, 'Original', 'failed edit must preserve original public state')
    assert.equal(failed.bills[0].edits.length, 0, 'failed edit must leave no audit or total changes')
    assert.equal(failed.lifetimeTotal, '1250.00')
    await d.database.db.exec('ALTER TABLE maintenance_bill_edits DROP CONSTRAINT controlled_edit')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    await d.page.getByRole('button', { name: 'Edit bill', exact: true }).click()
    form = d.page.getByRole('dialog', { name: 'Edit maintenance bill' })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2024-12-31')
    await form.getByLabel('Description', { exact: true }).fill('Final correction')
    await form.getByLabel('Correction reason', { exact: true }).fill('Correct work date')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    await d.restart()
    await expect(d.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30000 })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'EDIT17', exact: true }).click()
    await expect(d.page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 750.00')
    await expect(d.page.getByTestId('maintenance-year-2024')).toHaveText('2024 maintenance including VAT: SEK 750.00')
    await d.page.getByText('Bill audit history', { exact: true }).click()
    await expect(d.page.getByTestId('bill-audit')).toContainText('Original')
    await expect(d.page.getByTestId('bill-audit')).toContainText('1250.00')
    await expect(d.page.getByTestId('bill-audit')).toContainText('First correction')
    await expect(d.page.getByTestId('bill-audit')).toContainText('Invoice checked')
    await expect(d.page.getByTestId('bill-audit')).toContainText(d.email)
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})

test('native maintenance failed create retains inputs and retry saves once while failed reads are explicit', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop()
  try {
    await signInDesktop(d)
    const v = await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'RETRY17', vehicleType: 'Van', owner: 'Diginext' }))
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'RETRY17', exact: true }).click()
    await d.database.db.exec("ALTER TABLE maintenance_bills ADD CONSTRAINT controlled_bill_save CHECK (description <> 'Failure retained')")
    await d.page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Add maintenance bill', exact: true })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-12-31')
    await form.getByLabel('Description', { exact: true }).fill('Failure retained')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('750.01')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form.getByRole('alert'), 'failed bill create must show an actionable error').toContainText('Inventory service is unavailable')
    await expect(form.getByLabel('Description', { exact: true })).toHaveValue('Failure retained')
    await expect(form.getByLabel('Invoice total including VAT (SEK)', { exact: true })).toHaveValue('750.01')
    assert.equal((await d.page.evaluate(id => window.api.maintenance.history(id), v.id)).bills.length, 0, 'failed bill create cannot fabricate saved state')
    await d.database.db.exec('ALTER TABLE maintenance_bills DROP CONSTRAINT controlled_bill_save')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    const saved = await d.page.evaluate(id => window.api.maintenance.history(id), v.id)
    assert.equal(saved.bills.length, 1)
    assert.equal(saved.lifetimeTotal, '750.01')
    await d.database.db.exec('ALTER TABLE maintenance_bills RENAME TO unavailable_maintenance')
    await d.page.getByRole('button', { name: 'Refresh maintenance', exact: true }).click()
    await expect(d.page.getByRole('alert'), 'failed bill read must not appear as empty success').toContainText('Inventory service is unavailable')
    await expect(d.page.getByText('No maintenance bills yet.', { exact: true })).toHaveCount(0)
    await d.database.db.exec('ALTER TABLE unavailable_maintenance RENAME TO maintenance_bills')
    await d.page.getByRole('button', { name: 'Retry maintenance', exact: true }).click()
    await expect(d.page.getByRole('alert')).toHaveCount(0)
    await expect(d.page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 750.01')
    await d.page.reload()
    await expect(d.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30000 })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'RETRY17', exact: true }).click()
    assert.deepEqual(await d.page.evaluate(id => window.api.maintenance.history(id), v.id), saved, 'reload must preserve exact saved bill audit and totals')
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})

test('native maintenance denies anonymous signed out expired and untrusted window sessions', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop()
  try {
    async function denied(): Promise<void> {
      const outcomes = await d.page.evaluate(async () => {
        const input = { requestId: crypto.randomUUID(), maintenanceDate: '2025-01-01', description: 'Denied', invoiceTotal: '1', currency: 'SEK' as const }
        const outcomes: string[] = []
        for (const call of [() => window.api.maintenance.history(1), () => window.api.maintenance.create(1, input), () => window.api.maintenance.edit(1, 1, { ...input, expectedRevision: 0, reason: 'Denied' })]) {
          try { await call(); outcomes.push('allowed') } catch (e) { outcomes.push(String(e)) }
        }
        return outcomes
      })
      for (const o of outcomes) assert.match(o, /Not authorized/, 'all maintenance IPC operations must require trusted live session')
    }
    await expect(d.page.getByLabel('Email', { exact: true })).toBeVisible()
    await denied()
    await signInDesktop(d)
    const saved = await d.page.evaluate(async () => {
      const v = await window.api.vehicles.create({ registrationNumber: 'AUTH17', vehicleType: 'Van', owner: 'Diginext' })
      return window.api.maintenance.create(v.id, { requestId: crypto.randomUUID(), maintenanceDate: '2025-01-01', description: 'Private', invoiceTotal: '1', currency: 'SEK' })
    })
    await d.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(d.page.getByLabel('Email', { exact: true })).toBeVisible()
    const before = d.service.requests.filter(r => /maintenance/.test(r.path)).length
    await denied()
    assert.equal(d.service.requests.filter(r => /maintenance/.test(r.path)).length, before, 'session denials must stop before HTTP')
    await signInDesktop(d)
    assert.deepEqual(await d.page.evaluate(id => window.api.maintenance.history(id), saved.vehicleId), saved)
    await d.electron.evaluate(() => { Reflect.set(globalThis, '__maintenanceClock', Date.now); Date.now = () => 4102444800000 })
    await denied()
    await d.electron.evaluate(() => { Date.now = Reflect.get(globalThis, '__maintenanceClock'); Reflect.deleteProperty(globalThis, '__maintenanceClock') })
    const appPath = await d.electron.evaluate(({ app }) => app.getAppPath())
    const untrusted = await d.electron.evaluate(async ({ BrowserWindow }, appPath) => {
      const win = new BrowserWindow({ show: false, webPreferences: { preload: appPath + '/out/preload/index.js', contextIsolation: true, nodeIntegration: false, sandbox: false } })
      try { await win.loadURL('data:text/html,<p>Untrusted</p>'); return await win.webContents.executeJavaScript(`window.api.maintenance.history(1).then(()=> 'allowed',e=>e.message)`) }
      finally { win.destroy() }
    }, appPath)
    assert.match(untrusted, /Not authorized/, 'untrusted window must not inherit maintenance authority')
  } catch (e) { throw d.redact(e) } finally {
    try { await d.electron.evaluate(() => { const original = Reflect.get(globalThis, '__maintenanceClock'); if (original) Date.now = original }) } finally { await d.cleanup() }
  }
})

test('native maintenance late real read cannot replace an accepted bill save', { timeout: 180000 }, async () => {
  const { createServer } = await import('node:http')
  const { setTimeout: delay } = await import('node:timers/promises')
  const d = await launchTestDesktop()
  let release!: () => void, reached!: () => void
  const gate = new Promise<void>(r => { release = r }), atGate = new Promise<void>(r => { reached = r })
  let readFlushed!: () => void
  const flushed = new Promise<void>(r => { readFlushed = r })
  let held = false
  // A real loopback transport proxy forwards every operation and byte to the real service.
  // It delays exactly one completed GET response; no action or response content is fabricated.
  const proxy = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const upstream = await fetch(d.service.url + request.url, { method: request.method, headers: { Authorization: request.headers.authorization ?? '', 'Content-Type': 'application/json' }, body: chunks.length ? Buffer.concat(chunks) : undefined })
      const bytes = Buffer.from(await upstream.arrayBuffer())
      const hold = !held && request.method === 'GET' && request.url?.endsWith('/maintenance')
      if (hold) { held = true; reached(); await gate }
      response.writeHead(upstream.status, { 'Content-Type': 'application/json' }); response.end(bytes, () => { if (hold) readFlushed() })
    } catch { response.writeHead(502).end() }
  })
  try {
    await signInDesktop(d)
    await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'RACE17', vehicleType: 'Van', owner: 'Diginext' }))
    await new Promise<void>(r => proxy.listen(0, '127.0.0.1', r))
    const address = proxy.address(); assert.ok(address && typeof address !== 'string')
    await d.electron.evaluate((_electron, url) => { process.env.DIGINEXT_SERVICE_URL = url }, `http://127.0.0.1:${address.port}`)
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'RACE17', exact: true }).click()
    await Promise.race([atGate, delay(15000).then(() => { throw new Error('Real history response did not reach transport gate') })])
    await d.page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Add maintenance bill', exact: true })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-12-31')
    await form.getByLabel('Description', { exact: true }).fill('Saved after read began')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('1250')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(d.page.getByTestId('maintenance-lifetime')).toHaveText('Lifetime maintenance including VAT: SEK 1250.00')
    release(); await flushed; await delay(500)
    await expect(d.page.getByTestId('maintenance-lifetime'), 'late empty history must not overwrite accepted save').toHaveText('Lifetime maintenance including VAT: SEK 1250.00')
    await expect(d.page.getByRole('row').filter({ hasText: 'Saved after read began' })).toContainText('1250.00')
  } catch (e) { throw d.redact(e) } finally {
    release()
    try { await d.cleanup() } finally { await new Promise<void>(r => { proxy.closeAllConnections(); proxy.close(() => r()) }) }
  }
})
