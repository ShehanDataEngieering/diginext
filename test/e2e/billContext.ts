import { originalPdf } from '../support/billOriginals'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

async function expectContextDenied(d: Awaited<ReturnType<typeof launchTestDesktop>>): Promise<void> {
  const before = d.service.requests.filter(r => /bill-context/.test(r.path)).length
  const outcomes = await d.page.evaluate(async () => {
    const input = { requestId: crypto.randomUUID(), expectedBillRevision: 0, expectedMovementRevision: 0, expectedContextRevision: 0, stayId: 1, reason: 'Denied' }
    const results: string[] = []
    for (const call of [() => window.api.maintenance.context(1), () => window.api.maintenance.selectContext(1, 1, input)]) {
      try { await call(); results.push('allowed') } catch (e) { results.push(String(e)) }
    }
    return results
  })
  assert.equal(d.service.requests.filter(r => /bill-context/.test(r.path)).length, before, 'rejected desktop context operations must stop before HTTP')
  for (const result of outcomes) assert.match(result, /Not authorized/, 'both context IPC operations must require trusted live desktop authority')
}

test('native historical bill context keeps repeated stays separate after onward movement', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop()
  try {
    await expect(d.page.getByLabel('Email', { exact: true })).toBeVisible()
    await expectContextDenied(d)
    await signInDesktop(d)
    await d.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Bill project A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Bill project B', location: null, updatedBy: null, lastUpdatedDate: null })
      const v = await window.api.vehicles.create({ registrationNumber: 'CONTEXT19', vehicleType: 'Van', owner: 'Diginext' })
      let revision = 0, source: number | null = null
      for (const [date, destination] of [['2025-01-01', a.id], ['2025-01-04', b.id], ['2025-01-07', a.id], ['2025-01-10', b.id]] as const) {
        await window.api.vehicles.move(v.id, { requestId: crypto.randomUUID(), expectedRevision: revision++, fromProjectId: source, toProjectId: destination,
          eventDate: date, eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Historical responsible person' }, reason: '' })
        source = destination
      }
      for (const [date, amount, description] of [['2025-01-02', '1250', 'First visit service'], ['2025-01-08', '750', 'Second visit repair']] as const) {
        await window.api.maintenance.create(v.id, { requestId: crypto.randomUUID(), maintenanceDate: date, description, invoiceTotal: amount, currency: 'SEK' })
      }
    })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'CONTEXT19', exact: true }).click()
    const context = d.page.getByRole('region', { name: 'Historical bill context', exact: true })
    await expect(context, 'missing capability: show genuine historical stay bill context').toBeVisible()
    await expect(context.getByTestId('bill-stay').filter({ hasText: 'Bill project A' })).toHaveCount(2)
    await expect(context.getByTestId('bill-stay').filter({ hasText: 'First visit service' })).toContainText('3 Project Days')
    await expect(context.getByTestId('bill-stay').filter({ hasText: 'First visit service' })).toContainText('SEK 1250.00')
    await expect(context.getByTestId('bill-stay').filter({ hasText: 'Second visit repair' })).toContainText('SEK 750.00')
    await expect(context.getByTestId('bill-project-total').filter({ hasText: 'Bill project A' })).toContainText('SEK 2000.00')
    await expect(d.page.getByTestId('maintenance-lifetime')).toContainText('SEK 2000.00')
    await d.page.getByRole('button', { name: /^Projects/ }).click()
    await d.page.getByRole('button', { name: 'Vehicles at Bill project A', exact: true }).click()
    await d.page.getByRole('button', { name: 'Bill context for CONTEXT19', exact: true }).click()
    const projectContext = d.page.getByRole('region', { name: 'Historical bill context', exact: true })
    await expect(projectContext.getByTestId('bill-stay')).toHaveCount(2)
    await expect(projectContext.getByTestId('bill-project-total')).toContainText('SEK 2000.00')
    await projectContext.getByRole('button', { name: 'All vehicle bill history', exact: true }).click()
    const all = d.page.getByRole('dialog', { name: 'All vehicle bill history', exact: true })
    await expect(all.getByTestId('maintenance-lifetime')).toContainText('SEK 2000.00')
    await expect(all.getByRole('row').filter({ hasText: 'First visit service' })).toContainText('1250.00')
    await expect(all.getByRole('button', { name: 'Add maintenance bill', exact: true })).toBeVisible()
    assert.ok(d.service.requests.some(r => /maintenance$/.test(r.path) && r.bearer))
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})

test('native context read failure is explicit while bill creation remains available without context', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop()
  try {
    await signInDesktop(d)
    const v = await d.page.evaluate(() => window.api.vehicles.create({ registrationNumber: 'NO-CONTEXT19', vehicleType: 'Van', owner: 'Diginext' }))
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'NO-CONTEXT19', exact: true }).click()
    const context = d.page.getByRole('region', { name: 'Historical bill context', exact: true })
    await expect(context.getByText('Bill context status and selection history', { exact: true })).toBeVisible()
    await d.database.db.exec('ALTER TABLE maintenance_bill_context_events RENAME TO unavailable_context_events')
    await context.getByRole('button', { name: 'Refresh bill context', exact: true }).click()
    await expect(context.getByRole('alert'), 'failed context reads cannot look like empty success').toContainText('Inventory service is unavailable')
    await d.page.getByRole('button', { name: 'Add maintenance bill', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Add maintenance bill', exact: true })
    await form.getByLabel('Maintenance date', { exact: true }).fill('2025-01-01')
    await form.getByLabel('Description', { exact: true }).fill('Context not required')
    await form.getByLabel('Invoice total including VAT (SEK)', { exact: true }).fill('750')
    await form.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(form, 'bill creation must remain available during missing context').not.toBeVisible()
    await expect(d.page.getByTestId('maintenance-lifetime')).toContainText('SEK 750.00')
    assert.equal((await d.page.evaluate(id => window.api.maintenance.history(id), v.id)).bills.length, 1)
    await d.database.db.exec('ALTER TABLE unavailable_context_events RENAME TO maintenance_bill_context_events')
    await context.getByRole('button', { name: 'Refresh bill context', exact: true }).click()
    await expect(context.getByRole('alert')).toHaveCount(0)
    await expect(context).toContainText('Context not required · UNMATCHED')
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})

test('native explicit context selection retains failed inputs and invalidated choices require audited reselection', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop()
  try {
    await signInDesktop(d)
    const seeded = await d.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Choice A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Choice B', location: null, updatedBy: null, lastUpdatedDate: null })
      const v = await window.api.vehicles.create({ registrationNumber: 'CHOICE19', vehicleType: 'Van', owner: 'Diginext' })
      let revision = 0, source: number | null = null
      for (const [date, destination] of [['2025-01-01', a.id], ['2025-01-04', b.id], ['2025-01-06', null]] as const) {
        await window.api.vehicles.move(v.id, { requestId: crypto.randomUUID(), expectedRevision: revision++, fromProjectId: source, toProjectId: destination, eventDate: date, eventOrder: 1, odometerKm: '100', assignedBy: { kind: 'name', name: 'Responsible' }, reason: '' }); source = destination
      }
      const bills = await window.api.maintenance.create(v.id, { requestId: crypto.randomUUID(), maintenanceDate: '2025-01-04', description: 'Boundary work', currency: 'SEK', invoiceTotal: '1250' })
      const h = await window.api.maintenance.context(v.id)
      return { vehicleId: v.id, billId: bills.bills[0].id, first: h.stays[0].arrival.id, second: h.stays[1].arrival.id }
    })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    const filename = join(d.documents, 'context-original.pdf'); writeFileSync(filename, originalPdf)
    await d.page.evaluate(({ v, b, file }) => window.api.billOriginals.upload(v, b, file), { v: seeded.vehicleId, b: seeded.billId, file: filename })
    const original = await d.page.evaluate(({ v, b }) => window.api.billOriginals.read(v, b), { v: seeded.vehicleId, b: seeded.billId })
    await d.page.getByRole('button', { name: 'CHOICE19', exact: true }).click()
    const row = () => d.page.getByTestId(`bill-context-${seeded.billId}`)
    const status = () => row().getByTestId('bill-context-status')
    await expect(status()).toContainText('AMBIGUOUS')
    await row().getByRole('button', { name: 'Choose matching stay', exact: true }).click()
    const form = d.page.getByRole('dialog', { name: 'Select historical bill context', exact: true })
    await expect(form.getByLabel('Matching historical stay', { exact: true }), 'ambiguous stay choice must start empty').toHaveValue('')
    await form.getByRole('button', { name: 'Save bill context', exact: true }).click()
    await expect(form.getByRole('alert')).toContainText('Choose a matching stay')
    await form.getByLabel('Matching historical stay', { exact: true }).selectOption(String(seeded.first))
    await form.getByLabel('Selection reason', { exact: true }).fill('Verified site')
    await d.database.db.exec("ALTER TABLE maintenance_bill_context_events ADD CONSTRAINT controlled_context CHECK (reason <> 'Verified site')")
    await form.getByRole('button', { name: 'Save bill context', exact: true }).click()
    await expect(form.getByRole('alert'), 'real failed context save must retain the form').toContainText('Inventory service is unavailable')
    await expect(form.getByLabel('Selection reason', { exact: true })).toHaveValue('Verified site')
    assert.equal((await d.page.evaluate(id => window.api.maintenance.context(id), seeded.vehicleId)).bills[0].events.length, 0, 'failed selection must leave no audit event')
    await d.database.db.exec('ALTER TABLE maintenance_bill_context_events DROP CONSTRAINT controlled_context')
    await form.getByRole('button', { name: 'Save bill context', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(status()).toContainText(`Stay #${seeded.first}`)
    await row().getByRole('button', { name: 'Choose matching stay', exact: true }).click()
    await form.getByLabel('Matching historical stay', { exact: true }).selectOption(String(seeded.second))
    await form.getByLabel('Selection reason', { exact: true }).fill('Invoice confirms second site')
    await form.getByRole('button', { name: 'Save bill context', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(status()).toContainText(`Stay #${seeded.second}`)
    await d.page.getByRole('button', { name: 'Correct movement', exact: true }).nth(1).click()
    const correction = d.page.getByRole('dialog', { name: 'Audited correction', exact: true })
    await correction.getByLabel('Event date', { exact: true }).fill('2025-01-05')
    await correction.getByLabel('Correction reason', { exact: true }).fill('Actual arrival was next day')
    await correction.getByRole('button', { name: 'Save correction', exact: true }).click()
    await expect(correction).not.toBeVisible()
    await expect(status(), 'movement correction must refresh unresolved bill context').toContainText('UNRESOLVED')
    await row().getByRole('button', { name: 'Choose matching stay', exact: true }).click()
    await form.getByLabel('Matching historical stay', { exact: true }).selectOption(String(seeded.first))
    await form.getByLabel('Selection reason', { exact: true }).fill('Rechecked after movement correction')
    await form.getByRole('button', { name: 'Save bill context', exact: true }).click()
    await expect(form).not.toBeVisible()
    await d.page.getByRole('button', { name: 'Edit bill', exact: true }).click()
    const bill = d.page.getByRole('dialog', { name: 'Edit maintenance bill', exact: true })
    await bill.getByLabel('Maintenance date', { exact: true }).fill('2025-01-06')
    await bill.getByLabel('Correction reason', { exact: true }).fill('Checked maintenance date')
    await bill.getByRole('button', { name: 'Save bill', exact: true }).click()
    await expect(bill).not.toBeVisible()
    await expect(status(), 'bill date edit cannot leave a false matching context').toContainText('UNRESOLVED')
    const saved = await d.page.evaluate(id => window.api.maintenance.context(id), seeded.vehicleId)
    assert.equal(saved.bills[0].events.length, 5)
    await d.restart()
    await expect(d.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30000 })
    await d.page.getByRole('button', { name: 'Vehicles', exact: true }).click()
    await d.page.getByRole('button', { name: 'CHOICE19', exact: true }).click()
    await expect(status()).toContainText('UNRESOLVED')
    await row().getByText('Context audit history', { exact: true }).click()
    await expect(row()).toContainText('Verified site')
    await expect(row()).toContainText('Invoice confirms second site')
    await expect(row()).toContainText('Actual arrival was next day')
    await expect(row()).toContainText('Checked maintenance date')
    await expect(row()).toContainText(d.email)
    assert.deepEqual(await d.page.evaluate(id => window.api.maintenance.context(id), seeded.vehicleId), saved, 'full context audit must persist through native restart')
    assert.deepEqual(await d.page.evaluate(({ v, b }) => window.api.billOriginals.read(v, b), { v: seeded.vehicleId, b: seeded.billId }), original, 'context selections and corrections must retain exact original bytes and audit')
    const [viewer] = await Promise.all([d.electron.waitForEvent('window'), d.page.getByRole('button', { name: 'Open original bill', exact: true }).click()])
    await viewer.waitForURL(/original[.]pdf$/)
    const openedPath = fileURLToPath(viewer.url())
    assert.deepEqual(readFileSync(openedPath), originalPdf, 'context-corrected bill must reopen original storage bytes')
    assert.equal(await viewer.evaluate(() => typeof Reflect.get(window, 'api')), 'undefined')
    await viewer.close()
    await expect.poll(() => existsSync(openedPath)).toBe(false)
    await expect(d.page.getByTestId('maintenance-lifetime')).toContainText('SEK 1250.00')
    await d.electron.evaluate(() => { Reflect.set(globalThis, '__contextClock', Date.now); Date.now = () => 4102444800000 })
    try { await expectContextDenied(d) }
    finally { await d.electron.evaluate(() => { Date.now = Reflect.get(globalThis, '__contextClock'); Reflect.deleteProperty(globalThis, '__contextClock') }) }
    const appPath = await d.electron.evaluate(({ app }) => app.getAppPath())
    const untrusted = await d.electron.evaluate(async ({ BrowserWindow }, path) => {
      const win = new BrowserWindow({ show: false, webPreferences: { preload: path + '/out/preload/index.js', contextIsolation: true, nodeIntegration: false, sandbox: false } })
      try { await win.loadURL('data:text/html,<p>Untrusted context</p>'); return await win.webContents.executeJavaScript(`Promise.all([window.api.maintenance.context(1), window.api.maintenance.selectContext(1,1,{})].map(p=>p.then(()=> 'allowed',e=>e.message)))`) }
      finally { win.destroy() }
    }, appPath)
    for (const result of untrusted) assert.match(result, /Not authorized/, 'untrusted windows cannot read or select bill context')
    await d.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(d.page.getByLabel('Email', { exact: true })).toBeVisible()
    await expectContextDenied(d)
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})
