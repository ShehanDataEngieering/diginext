import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { utils, writeFile } from 'xlsx'
import { expect } from 'playwright/test'
import ExcelJS from 'exceljs'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native workbook Browse import shows serialized and quantity-only assignments through the authenticated service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let pickerInstalled = false
  try {
    await signInDesktop(desktop)
    // Independent hand-maintained fixture: left margin, row-10 headers and a
    // filename-derived project. Do not call the application's parser/builder.
    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial-Photo Evidence', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety Related Items', 1, 'Body Harness', 1, 'WB-IMPORT-01', '', '05/11/2026', 'Checked on site'])
    rows.push(['', 'Safety Related Items', 2, 'Ear Muffs', 2, '', '', '', ''])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    const source = join(desktop.profile, 'Inventory - Workbook North.xlsx')
    writeFile(workbook, source)

    // Control only the external OS picker. The UI, protected preload/IPC,
    // parsing, reconciliation, persistence and service actions remain real.
    await desktop.electron.evaluate(({ dialog }, filePath) => {
      Reflect.set(globalThis, '__diginextWorkbookOriginalPicker', dialog.showOpenDialog)
      Reflect.set(globalThis, '__diginextWorkbookPickerCalls', 0)
      dialog.showOpenDialog = async () => {
        Reflect.set(globalThis, '__diginextWorkbookPickerCalls', Reflect.get(globalThis, '__diginextWorkbookPickerCalls') + 1)
        return { canceled: false, filePaths: [filePath] }
      }
    }, source)
    pickerInstalled = true
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    const requestOffset = desktop.service.requests.length
    await desktop.page.getByRole('button', { name: 'Browse files', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: /^Import complete — Workbook North/ }),
      'a successful workbook import must show the reconciled project').toBeVisible()
    await expect(desktop.page.getByText('Units added: 3', { exact: false })).toBeVisible()
    await expect(desktop.page.getByText('New item types created: 2', { exact: false })).toBeVisible()
    assert.equal(await desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextWorkbookPickerCalls')), 1,
      'Browse must select the actual workbook through the external picker seam')

    const saved = await desktop.page.evaluate(async () => ({
      projects: await window.api.projects.list(), items: await window.api.items.list(), units: await window.api.itemUnits.list()
    }))
    assert.equal(saved.projects.length, 1)
    const project = saved.projects[0]
    assert.equal(project.name, 'Workbook North', 'import must preserve the filename-derived project identity')
    assert.equal(project.status, 'active')
    assert.deepEqual(saved.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)),
      [{ name: 'Body Harness', stock: 1 }, { name: 'Ear Muffs', stock: 2 }], 'workbook reconciliation must preserve actual stock counts')
    assert.equal(saved.units.length, 3, 'import must create one serialized and two manual units')
    for (const unit of saved.units) {
      assert.equal(unit.assignedProjectId, project.id, 'every imported unit must be assigned to the reconciled project')
      assert.equal(unit.status, 'In Use')
    }
    const serial = saved.units.find((unit) => unit.serialId === 'WB-IMPORT-01')
    assert.ok(serial, 'the imported serialized unit must be retrievable through the public API')
    assert.equal(serial.auditDate, '2026-11-05')
    assert.equal(serial.remarks, 'Checked on site')
    assert.equal(saved.units.filter((unit) => unit.serialId === null && unit.itemName === 'Ear Muffs').length, 2,
      'quantity-only imports must keep two manual units without invented serials')
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'WB-IMPORT-01' }),
      'the imported serialized assignment must be visible in the native unit table').toContainText('Workbook North')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })).toHaveCount(2)
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' }),
      'both quantity-only assignments must be visible in the native unit table').toContainText(['Workbook North', 'Workbook North'])

    assert.ok(desktop.service.requests.slice(requestOffset).some((request) =>
      request.method === 'POST' && request.path === '/v1/workbooks/import' && request.bearer),
    'native workbook import must cross the independently authenticated service boundary')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false,
      'workbook requests must not forward privileged desktop configuration')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (pickerInstalled) await desktop.electron.evaluate(({ dialog }) => {
        dialog.showOpenDialog = Reflect.get(globalThis, '__diginextWorkbookOriginalPicker')
        Reflect.deleteProperty(globalThis, '__diginextWorkbookOriginalPicker')
        Reflect.deleteProperty(globalThis, '__diginextWorkbookPickerCalls')
      })
    } finally { await desktop.cleanup() }
  }
})

test('native imported inventory closes out with handover actions current toolbox media and reopened authenticated report', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let controlsInstalled = false
  const unitPhoto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=', 'base64')
  const toolboxPhoto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAADklEQVR4nGNg+A+CQAQAFfQE/MAaDaIAAAAASUVORK5CYII=', 'base64')
  const rowWith = (sheet: ExcelJS.Worksheet, column: number, text: string): ExcelJS.Row => {
    let found: ExcelJS.Row | undefined
    sheet.eachRow((row) => { if (!found && row.getCell(column).text === text) found = row })
    assert.ok(found, `reopened handover workbook must contain ${text}`)
    return found
  }
  try {
    await signInDesktop(desktop)
    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety Related Items', 1, 'Closeout harness', 3, 'WB-HO-RETURN', '04/11/2026', 'Return from imported sheet'])
    rows.push(['', '', '', '', '', 'WB-HO-TRANSFER', '04/11/2026', 'Transfer from imported sheet'])
    rows.push(['', '', '', '', '', 'WB-HO-RETIRE', '04/11/2026', 'Retire from imported sheet'])
    rows.push(['', 'Safety Related Items', 2, 'Ear Muffs', 2, '', '', ''])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    const sourcePath = join(desktop.profile, 'Inventory - Workbook closeout source.xlsx')
    writeFile(workbook, sourcePath)
    await desktop.electron.evaluate(({ dialog }, path) => {
      const controls = { fetch: globalThis.fetch, open: dialog.showOpenDialog,
        save: dialog.showSaveDialog, saveSync: dialog.showSaveDialogSync, pickerCalls: 0, storageAttempts: 0, saveDialogCalls: 0 }
      Reflect.set(globalThis, '__diginextHandoverExternalControls', controls)
      dialog.showOpenDialog = async () => { controls.pickerCalls++; return { canceled: false, filePaths: [path] } }
      dialog.showSaveDialog = async () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
      dialog.showSaveDialogSync = () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
      globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes('/storage/v1/')) { controls.storageAttempts++; throw new Error('Test transport prohibited direct desktop Storage access.') }
        return controls.fetch(input, init)
      }
    }, sourcePath)
    controlsInstalled = true
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    await desktop.page.getByRole('button', { name: 'Browse files', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: /^Import complete — Workbook closeout source/ })).toBeVisible()
    await expect(desktop.page.getByText('Units added: 5', { exact: false })).toBeVisible()
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    for (const serial of ['WB-HO-RETURN', 'WB-HO-TRANSFER', 'WB-HO-RETIRE']) {
      await expect(desktop.page.getByRole('row').filter({ hasText: serial })).toContainText('Workbook closeout source')
    }
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })).toContainText(['Workbook closeout source', 'Workbook closeout source'])
    const photoPaths = { unit: join(desktop.profile, 'handover-unit-original.png'), toolbox: join(desktop.profile, 'handover-toolbox-original.png') }
    writeFileSync(photoPaths.unit, unitPhoto)
    writeFileSync(photoPaths.toolbox, toolboxPhoto)
    const fixture = await desktop.page.evaluate(async (paths) => {
      const source = (await window.api.projects.list()).find((project) => project.name === 'Workbook closeout source')
      if (!source) throw new Error('Imported closeout project is missing.')
      const units = await window.api.itemUnits.list({ projectId: source.id })
      const returned = units.find((unit) => unit.serialId === 'WB-HO-RETURN')
      const transferred = units.find((unit) => unit.serialId === 'WB-HO-TRANSFER')
      const retired = units.find((unit) => unit.serialId === 'WB-HO-RETIRE')
      if (!returned || !transferred || !retired) throw new Error('Imported closeout serials are missing.')
      const first = await window.api.photos.import(paths.unit)
      const toolbox = await window.api.photos.import(paths.toolbox)
      await window.api.itemUnits.update(transferred.id, { itemId: transferred.itemId, serialId: transferred.serialId,
        assignedProjectId: source.id, status: transferred.status, auditDate: transferred.auditDate, remarks: transferred.remarks,
        photoEvidenceRef: first.reference, photoRefs: [first.reference] })
      await window.api.photoLog.create({ label: 'Current toolbox overview', photoEvidenceRef: toolbox.reference, projectId: source.id })
      const updatedSource = await window.api.projects.update(source.id, { name: source.name, location: 'Synthetic closeout site',
        updatedBy: 'QA import coordinator', lastUpdatedDate: '2026-11-04' })
      const destination = await window.api.projects.create({ name: 'Workbook closeout destination', location: null, updatedBy: null, lastUpdatedDate: null })
      return { source: updatedSource, destination, returned, transferred, retired, manual: units.filter((unit) => unit.serialId === null) }
    }, photoPaths)
    assert.equal(fixture.manual.length, 2)
    const documents = await desktop.electron.evaluate(({ app }) => app.getPath('documents'))
    const beforeCloseout = await desktop.page.evaluate((id) => window.api.excel.exportProject(id), fixture.source.id)
    assert.equal(beforeCloseout.filePath, join(documents, 'Diginext Inventory Exports', 'Inventory - Workbook closeout source.xlsx'))
    assert.equal(existsSync(beforeCloseout.filePath), true)
    const preWorkbook = new ExcelJS.Workbook()
    await preWorkbook.xlsx.readFile(beforeCloseout.filePath)
    assert.ok(preWorkbook.model.media.some((media) => media.buffer && Buffer.from(media.buffer).equals(unitPhoto)),
      'the current unit original must be qualified before closeout without claiming a historical snapshot')

    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    const sourceRow = desktop.page.getByRole('row').filter({ hasText: fixture.source.name })
    await expect(sourceRow).toBeVisible()
    await sourceRow.hover()
    const requestOffset = desktop.service.requests.length
    await sourceRow.getByTitle('Start handover for this project', { exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'New handover', exact: true })).toBeVisible()
    await desktop.page.getByLabel('Date', { exact: true }).fill('2026-11-05')
    await desktop.page.getByLabel('Handed over by', { exact: true }).fill('QA sender')
    await desktop.page.getByLabel('Received by', { exact: true }).fill('QA receiver')
    await desktop.page.getByLabel('Notes', { exact: true }).fill('Imported inventory closeout')
    const returnedRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="WB-HO-RETURN"]') })
    await expect(returnedRow).toBeVisible()
    await returnedRow.getByRole('cell').nth(2).locator('input').fill('2026-11-05')
    await returnedRow.getByRole('cell').nth(3).locator('input').fill('Checked return')
    await returnedRow.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
    await returnedRow.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Return to stock', exact: true }).click()
    await returnedRow.getByRole('cell').nth(1).locator('input').fill('WB-HO-RETURN-CHECKED')
    const transferredRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="WB-HO-TRANSFER"]') })
    await transferredRow.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
    await transferredRow.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Transfer to another project', exact: true }).click()
    await transferredRow.getByRole('combobox').nth(2).click()
    await desktop.page.getByRole('option', { name: fixture.destination.name, exact: true }).click()
    const retiredRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="WB-HO-RETIRE"]') })
    await retiredRow.getByRole('cell').nth(2).locator('input').fill('2026-11-05')
    await retiredRow.getByRole('cell').nth(3).locator('input').fill('Incomplete kit')
    await retiredRow.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Damaged', exact: true }).click()
    await retiredRow.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Retire / Dispose', exact: true }).click()
    const manualRows = desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })
    await expect(manualRows).toHaveCount(2)
    for (const row of await manualRows.all()) {
      await row.getByRole('combobox').nth(0).click()
      await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
      await row.getByRole('combobox').nth(1).click()
      await desktop.page.getByRole('option', { name: 'Return to stock', exact: true }).click()
    }
    await desktop.page.getByRole('button', { name: 'Record handover & complete project', exact: true }).click()
    await expect(desktop.page.getByText('Handover recorded and project marked as completed.', { exact: true })).toBeVisible()
    const state = await desktop.page.evaluate(async ({ source, destination }) => {
      const [units, items, projects, transfers, handovers, forSource, forDestination] = await Promise.all([
        window.api.itemUnits.list(), window.api.items.list(), window.api.projects.list(), window.api.transfers.list(),
        window.api.handovers.list(), window.api.handovers.byProject(source.id), window.api.handovers.byProject(destination.id)
      ])
      return { units, items, projects, transfers, handovers, forSource, forDestination }
    }, fixture)
    assert.equal(state.units.length, 5)
    assert.deepEqual(state.projects.find((project) => project.id === fixture.source.id), { ...fixture.source, status: 'completed' })
    assert.deepEqual(state.projects.find((project) => project.id === fixture.destination.id), fixture.destination)
    assert.deepEqual(state.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)),
      [{ name: 'Closeout harness', stock: 3 }, { name: 'Ear Muffs', stock: 2 }], 'closeout must preserve physical stock including retired and manual units')
    const expectedUnits = [
      { id: fixture.returned.id, serial: 'WB-HO-RETURN-CHECKED', project: null, status: 'Available', retiredFrom: null, audit: '2026-11-05', remarks: 'Checked return' },
      { id: fixture.transferred.id, serial: 'WB-HO-TRANSFER', project: fixture.destination.id, status: 'In Use', retiredFrom: null, audit: '2026-11-04', remarks: 'Transfer from imported sheet' },
      { id: fixture.retired.id, serial: 'WB-HO-RETIRE', project: null, status: 'Retired-Damaged', retiredFrom: fixture.source.id, audit: '2026-11-05', remarks: 'Incomplete kit [2026-11-05 handover: Damaged]' },
      ...fixture.manual.map((unit) => ({ id: unit.id, serial: null, project: null, status: 'Available', retiredFrom: null, audit: null, remarks: null }))
    ].sort((a, b) => a.id - b.id)
    assert.deepEqual(state.units.map((unit) => ({ id: unit.id, serial: unit.serialId, project: unit.assignedProjectId, status: unit.status,
      retiredFrom: unit.retiredFromProjectId, audit: unit.auditDate, remarks: unit.remarks })).sort((a, b) => a.id - b.id), expectedUnits,
    'public unit reads must retain exact return transfer retirement manual identity and metadata outcomes')
    assert.equal(state.transfers.length, 1)
    const transfer = state.transfers[0]
    assert.ok(Number.isSafeInteger(transfer.id) && transfer.id > 0)
    assert.deepEqual(transfer, { id: transfer.id, date: '2026-11-05', itemId: fixture.transferred.itemId, serialId: 'WB-HO-TRANSFER', qty: 1,
      fromProjectId: fixture.source.id, toProjectId: fixture.destination.id, transferredBy: 'QA sender', authorizedBy: 'QA receiver', notes: 'Handover transfer', status: 'Completed' })
    assert.equal(state.handovers.length, 1)
    const handover = state.handovers[0]
    assert.ok(Number.isSafeInteger(handover.id) && handover.id > 0)
    assert.deepEqual(state.forSource, [handover])
    assert.deepEqual(state.forDestination, [])
    const { items: recorded, ...header } = handover
    assert.deepEqual(header, { id: handover.id, projectId: fixture.source.id, projectName: fixture.source.name, handoverDate: '2026-11-05',
      handedOverBy: 'QA sender', receivedBy: 'QA receiver', notes: 'Imported inventory closeout', signatureRef: null })
    assert.equal(recorded.length, 5)
    assert.equal(new Set(recorded.map((item) => item.id)).size, 5)
    for (const item of recorded) assert.equal(item.handoverId, handover.id)
    assert.deepEqual(recorded.map((item) => ({ unit: item.itemUnitId, serial: item.serialId, condition: item.condition, action: item.action,
      destination: item.transferProjectId, destinationName: item.transferProjectName })).sort((a, b) => a.unit - b.unit), [
      { unit: fixture.returned.id, serial: 'WB-HO-RETURN-CHECKED', condition: 'Good', action: 'Return to stock', destination: null, destinationName: null },
      { unit: fixture.transferred.id, serial: 'WB-HO-TRANSFER', condition: 'Good', action: 'Transfer to another project', destination: fixture.destination.id, destinationName: fixture.destination.name },
      { unit: fixture.retired.id, serial: 'WB-HO-RETIRE', condition: 'Damaged', action: 'Retire / Dispose', destination: null, destinationName: null },
      ...fixture.manual.map((unit) => ({ unit: unit.id, serial: null, condition: 'Good', action: 'Return to stock', destination: null, destinationName: null }))
    ].sort((a, b) => a.unit - b.unit), 'saved handover history must retain every recorded action and manual unit')

    const handoverPath = join(documents, 'Diginext Inventory Exports', 'Handover - Workbook closeout source - 2026-11-05.xlsx')
    assert.equal(existsSync(handoverPath), false)
    const exported = await desktop.page.evaluate((id) => window.api.excel.exportHandover(id), handover.id)
    assert.equal(exported.filePath, handoverPath, 'handover export must use the existing fixed Documents filename')
    assert.equal(existsSync(handoverPath), true, 'a successful handover export must write a real workbook file')
    const report = new ExcelJS.Workbook()
    await report.xlsx.readFile(handoverPath)
    const sheet = report.getWorksheet('Handover Report')
    assert.ok(sheet)
    assert.equal(sheet.getCell('D6').text, fixture.source.name)
    assert.equal(sheet.getCell('D7').text, 'QA sender')
    assert.equal(sheet.getCell('D8').text, 'QA receiver')
    assert.equal(sheet.getCell('D9').text, 'Imported inventory closeout')
    assert.equal(sheet.getCell('G6').text, '2026-11-05')
    assert.equal(rowWith(sheet, 4, 'Closeout harness').getCell(5).value, 3)
    assert.equal(rowWith(sheet, 4, 'Ear Muffs').getCell(5).value, 2)
    for (const [serial, condition, action, destination] of [
      ['WB-HO-RETURN-CHECKED', 'Good', 'Return to stock', ''],
      ['WB-HO-TRANSFER', 'Good', 'Transfer to another project', 'Workbook closeout destination'],
      ['WB-HO-RETIRE', 'Damaged', 'Retire / Dispose', '']
    ]) {
      const row = rowWith(sheet, 6, serial)
      assert.equal(row.getCell(11).text, '2026-11-05')
      assert.equal(row.getCell(12).text, condition)
      assert.equal(row.getCell(13).text, action)
      assert.equal(row.getCell(14).text, destination)
    }
    const manualReportRows: ExcelJS.Row[] = []
    sheet.eachRow((row) => { if (row.getCell(4).text === 'Ear Muffs' && row.getCell(13).text === 'Return to stock') manualReportRows.push(row) })
    assert.equal(manualReportRows.length, 2)
    for (const row of manualReportRows) assert.equal(row.getCell(6).text, '')
    // Current project toolbox media remains available after closeout. Unit
    // originals were qualified above; historical unit metadata/media is Ticket13.
    const toolbox = report.getWorksheet('Toolbox Photos')
    assert.ok(toolbox)
    assert.equal(toolbox.getCell('B2').text, 'Current toolbox overview')
    assert.equal(toolbox.getImages().length, 1)
    const image = report.getImage(Number(toolbox.getImages()[0].imageId))
    assert.ok(image.buffer)
    assert.deepEqual(Buffer.from(image.buffer), toolboxPhoto, 'reopened handover export must preserve the current toolbox original PNG bytes')
    await desktop.page.getByRole('button', { name: 'Handovers', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'Handover Records', exact: true })).toBeVisible()
    const recordHeader = desktop.page.getByRole('button').filter({ hasText: fixture.source.name }).filter({ hasText: 'Date: 2026-11-05' })
    await expect(recordHeader).toHaveCount(1)
    await recordHeader.click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'WB-HO-RETURN-CHECKED' })).toContainText('Return to stock')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'WB-HO-TRANSFER' })).toContainText(fixture.destination.name)
    await expect(desktop.page.getByRole('row').filter({ hasText: 'WB-HO-RETIRE' })).toContainText('Retire / Dispose')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })).toHaveCount(2)
    const external = await desktop.electron.evaluate(() => {
      const controls = Reflect.get(globalThis, '__diginextHandoverExternalControls')
      return { pickerCalls: controls.pickerCalls, storageAttempts: controls.storageAttempts, saveDialogCalls: controls.saveDialogCalls }
    })
    assert.deepEqual(external, { pickerCalls: 1, storageAttempts: 0, saveDialogCalls: 0 })
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
    const requests = desktop.service.requests.slice(requestOffset)
    const observed = Object.fromEntries([
      ['list', 'GET', '/v1/handovers'], ['byProject', 'GET', `/v1/handovers?projectId=${fixture.source.id}`],
      ['create', 'POST', '/v1/handovers'], ['export', 'POST', `/v1/workbooks/handovers/${handover.id}`]
    ].map(([name, method, path]) => [name, requests.some((request) => request.method === method && request.path === path && request.bearer)]))
    assert.deepEqual(observed, { list: true, byProject: true, create: true, export: true },
      'native handover closeout and export must cross independently authenticated service boundaries')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (controlsInstalled) await desktop.electron.evaluate(({ dialog }) => {
        const controls = Reflect.get(globalThis, '__diginextHandoverExternalControls')
        globalThis.fetch = controls.fetch
        dialog.showOpenDialog = controls.open
        dialog.showSaveDialog = controls.save
        dialog.showSaveDialogSync = controls.saveSync
        Reflect.deleteProperty(globalThis, '__diginextHandoverExternalControls')
      })
    } finally { await desktop.cleanup() }
  }
})

test('native project export preserves original media dated append and a separate blank template through authenticated HTTP', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let controlsInstalled = false
  const firstPhoto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=', 'base64')
  const secondPhoto = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAADklEQVR4nGNg+A+CQAQAFfQE/MAaDaIAAAAASUVORK5CYII=', 'base64')
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  const rowWith = (sheet: ExcelJS.Worksheet, column: number, text: string): ExcelJS.Row => {
    let found: ExcelJS.Row | undefined
    sheet.eachRow((row) => { if (!found && row.getCell(column).text === text) found = row })
    assert.ok(found, `reopened workbook must contain ${text}`)
    return found
  }
  const filledSheet = (workbook: ExcelJS.Workbook, tab: string, audit: string, remarks: string) => {
    const sheet = workbook.getWorksheet(tab)
    assert.ok(sheet, `reopened filled workbook must contain dated sheet ${tab}`)
    assert.equal(rowWith(sheet, 4, 'Export harness').getCell(5).value, 1)
    assert.equal(rowWith(sheet, 4, 'Ear Muffs').getCell(5).value, 2)
    const serial = rowWith(sheet, 6, 'WB-EXPORT-01')
    assert.equal(serial.getCell(8).text, audit)
    assert.equal(serial.getCell(9).text, remarks)
  }
  const originalImage = (workbook: ExcelJS.Workbook, tab: string): Buffer => {
    const sheet = workbook.getWorksheet(tab)
    assert.ok(sheet, `reopened workbook must contain original-photo sheet ${tab}`)
    const images = sheet.getImages()
    assert.equal(images.length, 1, 'each dated evidence sheet must contain the actual unit-cover image')
    const image = workbook.getImage(Number(images[0].imageId))
    assert.equal(image.extension, 'png')
    assert.ok(image.buffer, 'the reopened workbook must contain embedded original image bytes')
    return Buffer.from(image.buffer)
  }
  try {
    await signInDesktop(desktop)
    // Control external OS/provider boundaries only. No application operation,
    // workbook builder, authenticated HTTP response or file write is stubbed.
    await desktop.electron.evaluate(({ dialog }) => {
      const controls = { fetch: globalThis.fetch, save: dialog.showSaveDialog, saveSync: dialog.showSaveDialogSync,
        storageAttempts: 0, saveDialogCalls: 0 }
      Reflect.set(globalThis, '__diginextWorkbookExportExternalControls', controls)
      globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (url.includes('/storage/v1/')) {
          controls.storageAttempts++
          throw new Error('Test transport prohibited direct desktop Storage access.')
        }
        return controls.fetch(input, init)
      }
      dialog.showSaveDialog = async () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
      dialog.showSaveDialogSync = () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
    })
    controlsInstalled = true
    const paths = { first: join(desktop.profile, 'original-cover-first.png'), second: join(desktop.profile, 'original-cover-second.png') }
    writeFileSync(paths.first, firstPhoto)
    writeFileSync(paths.second, secondPhoto)
    const fixture = await desktop.page.evaluate(async (paths) => {
      const first = await window.api.photos.import(paths.first)
      const second = await window.api.photos.import(paths.second)
      const project = await window.api.projects.create({ name: 'Workbook export north', location: 'Synthetic export site',
        updatedBy: 'Synthetic coordinator', lastUpdatedDate: '2026-11-05' })
      const harness = await window.api.items.create({ category: 'Safety Related Items', name: 'Export harness', initialStock: 0 })
      const earMuffs = await window.api.items.create({ category: 'Safety Related Items', name: 'Ear Muffs', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: harness.id, serialId: 'WB-EXPORT-01', assignedProjectId: project.id,
        status: 'In Use', auditDate: '2026-11-05', remarks: 'Before re-export', photoEvidenceRef: first.reference, photoRefs: [first.reference] })
      for (let index = 0; index < 2; index++) await window.api.itemUnits.create({ itemId: earMuffs.id, serialId: null,
        assignedProjectId: project.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null })
      return { project, unit, firstReference: first.reference, secondReference: second.reference }
    }, paths)
    const documents = await desktop.electron.evaluate(({ app }) => app.getPath('documents'))
    const filledPath = join(documents, 'Diginext Inventory Exports', 'Inventory - Workbook export north.xlsx')
    const blankPath = join(documents, 'Diginext Inventory Exports', 'Inventory - Workbook export north - blank template.xlsx')
    assert.equal(existsSync(filledPath), false, 'the owned filled export must start absent')
    assert.equal(existsSync(blankPath), false, 'the owned blank template must start absent')
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    let projectRow = desktop.page.getByRole('row').filter({ hasText: fixture.project.name })
    await expect(projectRow).toBeVisible()
    const requestOffset = desktop.service.requests.length
    await projectRow.hover()
    await projectRow.getByTitle('Export inventory sheet for Workbook export north', { exact: true }).click()
    await expect(desktop.page.getByText(`Exported "Workbook export north" to ${filledPath}`, { exact: true })).toBeVisible()
    assert.equal(existsSync(filledPath), true, 'a successful filled export must write a real file under fixed Documents')
    const first = new ExcelJS.Workbook()
    await first.xlsx.readFile(filledPath)
    filledSheet(first, 'November 5', '2026-11-05', 'Before re-export')
    assert.deepEqual(originalImage(first, 'images November 5'), firstPhoto,
      'filled project export must embed the original current unit-cover PNG bytes')
    const firstMeta = first.getWorksheet('_diginext_meta')
    assert.ok(firstMeta)
    assert.equal(firstMeta.state, 'hidden')
    assert.equal(firstMeta.getCell('B3').value, fixture.project.id)
    assert.equal(firstMeta.getCell('B4').value, fixture.project.name)

    first.addWorksheet('QA owned sentinel').getCell('A1').value = 'QA07-SENTINEL-MUST-SURVIVE'
    await first.xlsx.writeFile(filledPath)
    const beforeAppend = digest(readFileSync(filledPath))
    await desktop.page.evaluate(async ({ project, unit, firstReference, secondReference }) => {
      await window.api.itemUnits.update(unit.id, { itemId: unit.itemId, serialId: unit.serialId,
        assignedProjectId: project.id, status: 'In Use', auditDate: '2026-11-06', remarks: 'After re-export',
        photoEvidenceRef: secondReference, photoRefs: [secondReference, firstReference] })
      await window.api.projects.update(project.id, { name: project.name, location: project.location,
        updatedBy: project.updatedBy, lastUpdatedDate: '2026-11-06' })
    }, fixture)
    // Remount Projects so the new completion notice cannot be mistaken for
    // the preceding export's identical success text.
    await desktop.page.getByRole('button', { name: 'Items', exact: true }).click()
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    projectRow = desktop.page.getByRole('row').filter({ hasText: fixture.project.name })
    await expect(projectRow).toBeVisible()
    await projectRow.hover()
    await projectRow.getByTitle('Export inventory sheet for Workbook export north', { exact: true }).click()
    await expect(desktop.page.getByText(`Exported "Workbook export north" to ${filledPath}`, { exact: true })).toBeVisible()
    assert.equal(existsSync(filledPath), true)
    const afterAppend = digest(readFileSync(filledPath))
    assert.notEqual(afterAppend, beforeAppend, 'successful re-export must change the actual existing workbook contents')
    const appended = new ExcelJS.Workbook()
    await appended.xlsx.readFile(filledPath)
    assert.equal(appended.getWorksheet('QA owned sentinel')?.getCell('A1').value, 'QA07-SENTINEL-MUST-SURVIVE',
      'actual re-export must retain the test-owned sheet from the existing workbook')
    filledSheet(appended, 'November 5', '2026-11-05', 'Before re-export')
    filledSheet(appended, 'November 6', '2026-11-06', 'After re-export')
    assert.deepEqual(originalImage(appended, 'images November 5'), firstPhoto, 'append must preserve the earlier dated sheet original media')
    assert.deepEqual(originalImage(appended, 'images November 6'), secondPhoto, 'append must embed the new current-cover original media')

    const blankResult = await desktop.page.evaluate((id) => window.api.excel.exportProject(id, true), fixture.project.id)
    assert.equal(blankResult.filePath, blankPath, 'blank export must use its separate fixed Documents filename')
    assert.equal(existsSync(blankPath), true, 'successful blank export must write an actual standalone file')
    const blank = new ExcelJS.Workbook()
    await blank.xlsx.readFile(blankPath)
    assert.deepEqual(blank.worksheets.map((sheet) => sheet.name), ['November 6', '_diginext_meta'],
      'blank template must contain only its current item sheet and marker, with no populated history')
    const blankData = blank.getWorksheet('November 6')
    assert.ok(blankData)
    rowWith(blankData, 4, 'Export harness')
    rowWith(blankData, 4, 'Ear Muffs')
    for (let row = 11; row <= blankData.rowCount; row++) {
      for (const column of [5, 6, 8, 9]) assert.equal(blankData.getCell(row, column).text, '',
        'blank template quantity serial audit and remarks fields must be empty')
    }
    assert.equal(blankData.getImages().length, 1, 'blank template keeps its logo without populated evidence media')
    assert.equal(blank.model.media.length, 1, 'blank template must not retain unreferenced original-photo media from populated history')
    assert.equal(blank.getWorksheet('_diginext_meta')?.getCell('B3').value, fixture.project.id)
    assert.equal(digest(readFileSync(filledPath)), afterAppend, 'blank export must not change the filled workbook contents')
    const external = await desktop.electron.evaluate(() => {
      const controls = Reflect.get(globalThis, '__diginextWorkbookExportExternalControls')
      return { storageAttempts: controls.storageAttempts, saveDialogCalls: controls.saveDialogCalls }
    })
    assert.equal(external.storageAttempts, 0, 'project workbook exports must not access private Storage directly from main')
    assert.equal(external.saveDialogCalls, 0, 'project workbook exports must not open a native save dialog')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false,
      'project export requests must not forward privileged desktop configuration')
    const exportRequests = desktop.service.requests.slice(requestOffset).filter((request) =>
      request.method === 'POST' && request.path === `/v1/workbooks/projects/${fixture.project.id}` && request.bearer)
    assert.equal(exportRequests.length, 3, 'native project exports must cross the independently authenticated service boundary')
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (controlsInstalled) await desktop.electron.evaluate(({ dialog }) => {
        const controls = Reflect.get(globalThis, '__diginextWorkbookExportExternalControls')
        globalThis.fetch = controls.fetch
        dialog.showSaveDialog = controls.save
        dialog.showSaveDialogSync = controls.saveSync
        Reflect.deleteProperty(globalThis, '__diginextWorkbookExportExternalControls')
      })
    } finally { await desktop.cleanup() }
  }
})
