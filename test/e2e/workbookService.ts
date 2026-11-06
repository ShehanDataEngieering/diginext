import { fillMovementFixture, movementFixtures } from '../support/movementFixtures'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { read, utils, writeFile } from 'xlsx'
import { expect } from 'playwright/test'
import ExcelJS from 'exceljs'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'
import { signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { HANDOVER_ACTIONS, type Handover, type HandoverInput, type Item, type ItemUnitWithDetails,
  type Project, type Transfer } from '../../src/shared/ipc'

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
    await fillMovementFixture(desktop.page.getByRole('region', { name: 'Workbook movement', exact: true }))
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
        const started = Date.now()
        const response = await controls.fetch(input, init)
        if (url.endsWith('/v1/handovers') && init?.method === 'POST') Reflect.set(controls, 'closeoutResponse', { status: response.status, elapsedMs: Date.now() - started })
        return response
      }
    }, sourcePath)
    controlsInstalled = true
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    await fillMovementFixture(desktop.page.getByRole('region', { name: 'Workbook movement', exact: true }))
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
      await window.api.itemUnits.update(retired.id, { itemId: retired.itemId, serialId: retired.serialId,
        assignedProjectId: source.id, status: retired.status, auditDate: retired.auditDate, remarks: retired.remarks,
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
    await fillMovementFixture(desktop.page.getByRole('region', { name: 'Handover movement', exact: true }))
    await desktop.page.getByRole('button', { name: 'Record handover & complete project', exact: true }).click()
    await expect(desktop.page.getByText('Handover recorded and project marked as completed.', { exact: true })).toBeVisible({ timeout: 30_000 })
    const actualCloseout = await desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextHandoverExternalControls').closeoutResponse)
    assert.equal(actualCloseout.status, 201, 'real handover completion must return committed success')
    assert.ok(actualCloseout.elapsedMs < 15_000, 'completion must fit the actual desktop HTTP deadline')
    console.log(`Actual evidence closeout HTTP ${actualCloseout.status} in ${actualCloseout.elapsedMs} ms`)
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
    const { items: recorded, evidence: _evidence, ...header } = handover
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
    assert.equal(rowWith(sheet, 6, 'WB-HO-TRANSFER').getCell(8).text, '2026-11-04',
      'completed export must retain audit evidence after the unit leaves the source project')
    assert.equal(rowWith(sheet, 6, 'WB-HO-TRANSFER').getCell(9).text, 'Transfer from imported sheet')
    assert.ok(report.model.media.some((media) => media.buffer && Buffer.from(media.buffer).equals(unitPhoto)),
      'completed export must retain original private unit bytes after movement')
    const retiredEvidence = rowWith(sheet, 6, 'WB-HO-RETIRE')
    assert.equal(retiredEvidence.getCell(8).text, '2026-11-04', 'retired-unit original audit date must survive workbook reopening')
    assert.equal(retiredEvidence.getCell(9).text, 'Retire from imported sheet', 'retired-unit original remarks must remain separate from entered retirement facts')
    const capturedRetirement = handover.evidence?.units.find((entry) => entry.unitId === fixture.retired.id)
    assert.equal(capturedRetirement?.entered?.remarks, 'Incomplete kit')
    const itemPhotos = report.getWorksheet('Item Photos')!
    const retiredPhotoRow = rowWith(itemPhotos, 2, 'WB-HO-RETIRE')
    const retiredImage = itemPhotos.getImages().find((image) => image.range.tl.nativeRow === retiredPhotoRow.number - 1)
    assert.ok(retiredImage, 'retired-unit attached original photo must remain in the saved report')
    assert.deepEqual(Buffer.from(report.getImage(Number(retiredImage.imageId)).buffer!), unitPhoto,
      'reopened retired-unit photo must retain actual original private bytes')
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
      const unit = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'WB-EXPORT-01', assignedProjectId: project.id,
        status: 'In Use', auditDate: '2026-11-05', remarks: 'Before re-export', photoEvidenceRef: first.reference, photoRefs: [first.reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      for (let index = 0; index < 2; index++) await window.api.itemUnits.create({ ...({ itemId: earMuffs.id, serialId: null,
        assignedProjectId: project.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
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

test('native workbook and handover operations enforce each expired main session and independent service identity rejection', { timeout: 360_000 }, async () => {
  type Desktop = Awaited<ReturnType<typeof launchTestDesktop>>
  type Service = Awaited<ReturnType<typeof startTestService>>
  type CallInput = { filePath: string; projectId: number; handoverProjectId: number; handoverId: number; handoverInput: HandoverInput }
  const methods = ['excel.importProject', 'excel.exportProject', 'excel.exportHandover',
    'handovers.list', 'handovers.byProject', 'handovers.create'] as const
  type Method = (typeof methods)[number]
  const mainError = 'Not authorized — a valid session in the trusted app window is required.'
  const serviceError = 'Your session was rejected by the inventory service. Sign out and sign in again.'
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  const domainError = (message: string) => message.replace(/^Error invoking remote method '[^']+': Error: /, '')
  const documentsSnapshot = (directory: string): Record<string, string> => {
    const entries: Record<string, string> = {}
    const walk = (relative: string) => {
      for (const entry of readdirSync(join(directory, relative), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const name = join(relative, entry.name)
        assert.equal(entry.isSymbolicLink(), false, 'owned Documents fixtures must not follow external symlinks')
        if (entry.isDirectory()) { entries[`directory:${name}`] = 'directory'; walk(name) }
        else { assert.equal(entry.isFile(), true); entries[`file:${name}`] = digest(readFileSync(join(directory, name))) }
      }
    }
    walk('')
    return entries
  }
  const prepare = async (desktop: Desktop, reference: Service, token: string) => {
    const fixtureInputs = movementFixtures(async () => { const response = await fetch(`${reference.url}/v1/item-units`, { headers: { Authorization: `Bearer ${token}` } }); assert.equal(response.status, 200); return response.json() })
    const request = async <T>(path: string, method = 'GET', body?: unknown, expectedStatus = method === 'POST' ? 201 : 200): Promise<T> => {
      const response = await fetch(`${reference.url}${path}`, { method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(await fixtureInputs.object(path, method, body)), signal: AbortSignal.timeout(15_000) })
      assert.equal(response.status, expectedStatus, `real reference HTTP fixture operation must succeed: ${method} ${path}`)
      return response.json()
    }
    const active = await request<Project>('/v1/projects', 'POST', {
      name: 'Native auth active site', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const closed = await request<Project>('/v1/projects', 'POST', {
      name: 'Native auth handover site', location: null, updatedBy: null, lastUpdatedDate: '2026-11-05'
    })
    const item = await request<Item>('/v1/items', 'POST', { category: 'Safety', name: 'Native auth harness', initialStock: 0 })
    const activeUnit = await request<ItemUnitWithDetails>('/v1/item-units', 'POST', {
      itemId: item.id, serialId: 'NATIVE-WB-AUTH-ACTIVE', assignedProjectId: null, status: 'Available',
      photoEvidenceRef: null, auditDate: '2026-10-01', remarks: 'Preserve active native inventory'
    })
    assert.deepEqual(await request('/v1/item-units/move', 'POST', {
      unitIds: [activeUnit.id], toProjectId: active.id, date: '2026-11-05',
      transferredBy: 'QA fixture', authorizedBy: null, notes: 'Preserve native authorization history'
    }, 200), { movedCount: 1, skippedRetired: 0 })
    const closedUnit = await request<ItemUnitWithDetails>('/v1/item-units', 'POST', {
      itemId: item.id, serialId: 'NATIVE-WB-AUTH-CLOSED', assignedProjectId: closed.id, status: 'In Use',
      photoEvidenceRef: null, auditDate: '2026-10-02', remarks: 'Preserve recorded native handover'
    })
    const saved = await request<Handover>('/v1/handovers', 'POST', {
      projectId: closed.id, handoverDate: '2026-11-05', handedOverBy: 'QA fixture', receivedBy: null,
      notes: 'Native authorization saved handover', signatureRef: null,
      items: [{ itemUnitId: closedUnit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }]
    } satisfies HandoverInput)
    for (const id of [active.id, closed.id, activeUnit.id, saved.id]) assert.ok(Number.isSafeInteger(id) && id > 0)
    assert.deepEqual(await request(`/v1/handovers?projectId=${closed.id}`), [saved])
    const state = async () => {
      const [projects, items, units, transfers, handovers] = await Promise.all([
        request<Project[]>('/v1/projects'), request<Item[]>('/v1/items'), request<ItemUnitWithDetails[]>('/v1/item-units'),
        request<Transfer[]>('/v1/transfers'), request<Handover[]>('/v1/handovers')
      ])
      return { projects, items, units, transfers, handovers }
    }
    const before = await state()
    assert.equal(before.projects.length, 2)
    assert.equal(before.projects.find((project) => project.id === active.id)?.status, 'active')
    assert.equal(before.projects.find((project) => project.id === closed.id)?.status, 'completed')
    assert.equal(before.items[0].initialStock, 2)
    assert.equal(before.units.length, 2)
    assert.equal(before.transfers.length, 1)
    assert.deepEqual(before.handovers, [saved])

    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety', 1, 'Native auth harness', 1, 'NATIVE-WB-AUTH-ACTIVE', '05/11/2026', 'Denied edits must not land'])
    rows.push(['', 'Site Tools', 2, 'Native auth manual kit', 2, '', '', ''])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', active.id],
      ['projectName', 'Native auth active site'], ['exportedAt', '2026-11-05T10:00:00.000Z']
    ]), '_diginext_meta')
    const filePath = join(desktop.profile, 'Inventory - Native auth active site.xlsx')
    writeFile(workbook, filePath)
    const readable = read(readFileSync(filePath), { type: 'buffer' })
    assert.equal(readable.Sheets.in.D10?.v, 'Item Name')
    assert.equal(readable.Sheets.in.F10?.v, 'Serial Number/s')
    assert.equal(readable.Sheets._diginext_meta.B3?.v, active.id)
    const documents = await desktop.electron.evaluate(({ app }) => app.getPath('documents'))
    assert.equal(documents, join(desktop.profile, '..', 'documents'), 'only this desktop instance owns the observed Documents directory')
    writeFileSync(join(documents, 'qa-native-auth-sentinel.txt'), 'Retain owned native authorization Documents sentinel.\n')
    const filesBefore = documentsSnapshot(documents)
    const inputHash = digest(readFileSync(filePath))
    const input: CallInput = {
      filePath, projectId: active.id, handoverProjectId: closed.id, handoverId: saved.id,
      handoverInput: { projectId: active.id, handoverDate: '2026-11-05', handedOverBy: 'Denied caller', receivedBy: null,
        notes: 'Denied closeout must not land', signatureRef: null,
        items: [{ itemUnitId: activeUnit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }] }
    }
    return { input, state, before, documents, filesBefore, inputHash }
  }
  const invoke = (desktop: Desktop, method: Method, input: CallInput) => desktop.page.evaluate(async ({ method, input }) => {
    try {
      switch (method) {
        case 'excel.importProject': await window.api.excel.importProject(input.filePath, input.projectId, false); break
        case 'excel.exportProject': await window.api.excel.exportProject(input.projectId); break
        case 'excel.exportHandover': await window.api.excel.exportHandover(input.handoverId); break
        case 'handovers.list': await window.api.handovers.list(); break
        case 'handovers.byProject': await window.api.handovers.byProject(input.handoverProjectId); break
        case 'handovers.create': await window.api.handovers.create(input.handoverInput); break
      }
      return 'allowed'
    } catch (error) { return error instanceof Error ? error.message : String(error) }
  }, { method, input })

  // Never overlap desktops, profiles, fixture databases or their cleanup.
  for (const mode of ['expired main session', 'independent service denial'] as const) {
    const desktop = await launchTestDesktop(mode === 'independent service denial'
      ? { serviceAuthKey: 'synthetic-invalid-public-key' } : {})
    let reference: Service | undefined
    let clockInstalled = false
    const restoreClock = () => desktop.electron.evaluate(() => {
      const original = Reflect.get(globalThis, '__diginextWorkbookAuthRestoreClock')
      if (original) Date.now = original
    })
    try {
      if (mode === 'expired main session') await signInDesktop(desktop)
      else {
        await desktop.page.getByLabel('Email', { exact: true }).fill(desktop.email)
        await desktop.page.getByLabel('Password', { exact: true }).fill(desktop.password)
        await desktop.page.getByRole('button', { name: 'Sign In', exact: true }).click()
        await expect(desktop.page.getByRole('alert'), 'the real service must reject the otherwise verified UI session')
          .toContainText(serviceError, { timeout: 30_000 })
      }
      const session = await signInTestAccount(desktop.email, desktop.password)
      desktop.protectSecret(session.token)
      assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true,
        'main must really verify the staff token independently of the service configuration')
      if (mode === 'independent service denial') reference = await startTestService(desktop.database.db)
      const fixture = await prepare(desktop, reference ?? desktop.service, session.token)
      if (mode === 'expired main session') {
        await desktop.electron.evaluate(() => Reflect.set(globalThis, '__diginextWorkbookAuthRestoreClock', Date.now))
        clockInstalled = true
      }
      for (const method of methods) {
        if (clockInstalled) await restoreClock()
        assert.equal(await desktop.page.evaluate((token) => window.api.auth.verifySession(token), session.token), true,
          `${method} must start from a real verified binding rather than a previous call's invalidated session`)
        const offset = desktop.service.requests.length
        let result: string
        try {
          if (clockInstalled) await desktop.electron.evaluate((_electron, now) => { Date.now = () => now }, (session.expiresAt + 1) * 1000)
          result = await invoke(desktop, method, fixture.input)
        } finally { if (clockInstalled) await restoreClock() }
        assert.equal(domainError(result), mode === 'expired main session' ? mainError : serviceError,
          `${method} must reject at the intended ${mode} boundary with the exact public error`)
        const observed = desktop.service.requests.slice(offset)
        if (mode === 'expired main session') {
          assert.equal(observed.length, 0, `${method} expiry must reject before any inventory HTTP request`)
        } else {
          // Exports legitimately reject at an authenticated project/handover
          // lookup before their workbook POST. Observe real requests per call.
          assert.ok(observed.length > 0, `${method} must reach the real independently rejecting service`)
          for (const request of observed) {
            assert.equal(request.bearer, true, `${method} service denial must follow an actual bearer request`)
            assert.equal(request.privilegedHeader, false, `${method} must not forward privileged desktop configuration`)
          }
        }
        assert.deepEqual(await fixture.state(), fixture.before,
          `${method} ${mode} must preserve public projects items units stocks transfers and handovers without a DB fallback`)
        assert.deepEqual(documentsSnapshot(fixture.documents), fixture.filesBefore,
          `${method} ${mode} must not create change or remove owned Documents outputs`)
        assert.equal(digest(readFileSync(fixture.input.filePath)), fixture.inputHash,
          `${method} ${mode} must preserve the actual readable input workbook bytes`)
      }
      assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
    } catch (error) { throw desktop.redact(error) } finally {
      try {
        if (clockInstalled) {
          await restoreClock()
          await desktop.electron.evaluate(() => Reflect.deleteProperty(globalThis, '__diginextWorkbookAuthRestoreClock'))
        }
      } finally { try { await reference?.cleanup() } finally { await desktop.cleanup() } }
    }
  }
})

test('native handover filled-in workbook import only annotates the selected project and preserves foreign unknown and manual inventory', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let controlsInstalled = false
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const alpha = await window.api.projects.create({ name: 'Alpha', location: 'Alpha retained location',
        updatedBy: 'Alpha coordinator', lastUpdatedDate: '2026-10-01' })
      const beta = await window.api.projects.create({ name: 'Beta', location: 'Beta retained location',
        updatedBy: 'Beta coordinator', lastUpdatedDate: '2026-10-02' })
      const harness = await window.api.items.create({ category: 'Safety Related Items', name: 'Body Harness', initialStock: 0 })
      const earMuffs = await window.api.items.create({ category: 'Safety Related Items', name: 'Ear Muffs', initialStock: 0 })
      const alphaUnit = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'RC-ALPHA', assignedProjectId: null,
        status: 'Available', auditDate: '2026-10-01', remarks: 'Alpha original remarks', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const moved = await (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1007, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })({ unitIds: [alphaUnit.id], toProjectId: alpha.id, date: '2026-11-04',
        transferredBy: 'QA existing history', authorizedBy: null, notes: 'Retain this movement during annotation import' })
      const betaUnit = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'RC-BETA', assignedProjectId: beta.id,
        status: 'In Use', auditDate: '2026-10-02', remarks: 'Beta retained metadata', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const manual: ItemUnitWithDetails[] = []
      for (let index = 0; index < 3; index++) manual.push(await window.api.itemUnits.create({ ...({ itemId: earMuffs.id, serialId: null,
        assignedProjectId: alpha.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } }))
      return { alpha, beta, alphaUnit, betaUnit, manual, moved }
    })
    assert.deepEqual(fixture.moved, { movedCount: 1, skippedRetired: 0 })
    assert.ok(Number.isSafeInteger(fixture.alpha.id) && fixture.alpha.id > 0)
    const publicState = () => desktop.page.evaluate(async () => {
      const [projects, items, units, transfers, handovers] = await Promise.all([
        window.api.projects.list(), window.api.items.list(), window.api.itemUnits.list(),
        window.api.transfers.list(), window.api.handovers.list()
      ])
      return { projects, items, units, transfers, handovers }
    })
    const before = await publicState()
    assert.equal(before.projects.length, 2)
    assert.equal(before.projects.every((project) => project.status === 'active'), true)
    assert.deepEqual(before.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)),
      [{ name: 'Body Harness', stock: 2 }, { name: 'Ear Muffs', stock: 3 }])
    assert.equal(before.units.length, 5)
    assert.equal(before.transfers.length, 1)
    assert.deepEqual(before.handovers, [])

    // Literal independent fixture: one owned annotation, one foreign serial,
    // one unknown serial/item, and one manual block with a smaller quantity.
    const workbook = utils.book_new()
    const rows: (string | number)[][] = Array.from({ length: 9 }, () => [''])
    rows.push(['', 'Category', 'Item No', 'Item Name', 'Quantity', 'Serial Number/s', 'Initial Audit Date', 'Remarks'])
    rows.push(['', 'Safety Related Items', 1, 'Body Harness', 2, 'RC-ALPHA', '05/11/2026', 'Checked on site'])
    rows.push(['', '', '', '', '', 'RC-BETA', '06/11/2026', 'Beta incoming metadata must not land'])
    rows.push(['', 'Site Tools', 2, 'Unregistered kit', 1, 'RC-NEW', '07/11/2026', 'Unknown serial must remain absent'])
    rows.push(['', 'Safety Related Items', 3, 'Ear Muffs', 1, '', '', ''])
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'in')
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', fixture.alpha.id],
      ['projectName', 'Alpha'], ['exportedAt', '2026-11-05T10:00:00.000Z']
    ]), '_diginext_meta')
    const source = join(desktop.profile, 'Inventory - Alpha.xlsx')
    writeFile(workbook, source)
    const sourceHash = createHash('sha256').update(readFileSync(source)).digest('hex')
    const readable = read(readFileSync(source), { type: 'buffer' })
    assert.equal(readable.Sheets.in.D10?.v, 'Item Name')
    assert.equal(readable.Sheets.in.F11?.v, 'RC-ALPHA')
    assert.equal(readable.Sheets.in.F12?.v, 'RC-BETA')
    assert.equal(readable.Sheets.in.D13?.v, 'Unregistered kit')
    assert.equal(readable.Sheets.in.E14?.v, 1)
    assert.equal(readable.Sheets._diginext_meta.B3?.v, fixture.alpha.id)
    assert.equal(readable.Sheets._diginext_meta.B5?.v, '2026-11-05T10:00:00.000Z')

    await desktop.electron.evaluate(({ dialog }, sourcePath) => {
      const observations: { request: { method: string; path: string; fileName: string | null;
        expectedProjectId: number | null; reconcileOnly: boolean | null }; summary: Record<string, unknown> | null }[] = []
      const controls = { fetch: globalThis.fetch, picker: dialog.showOpenDialog, pickerCalls: 0, observations }
      Reflect.set(globalThis, '__diginextReconcileOnlyExternalControls', controls)
      dialog.showOpenDialog = async () => { controls.pickerCalls++; return { canceled: false, filePaths: [sourcePath] } }
      globalThis.fetch = async (...args: Parameters<typeof globalThis.fetch>) => {
        const response = await controls.fetch(...args)
        // Observation cannot substitute a response, alter arguments or turn an
        // observer parse failure into a different application outcome.
        try {
          const [input, init] = args
          const url = new URL(input instanceof Request ? input.url : String(input))
          const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
          if (url.pathname === '/v1/workbooks/import' && method === 'POST') {
            let value: Record<string, unknown> = {}
            try { if (typeof init?.body === 'string') value = JSON.parse(init.body) } catch { /* missing observation below */ }
            const request = { method, path: url.pathname,
              fileName: typeof value.fileName === 'string' ? value.fileName.split(/[\\/]/).pop() ?? null : null,
              expectedProjectId: typeof value.expectedProjectId === 'number' ? value.expectedProjectId : null,
              reconcileOnly: typeof value.reconcileOnly === 'boolean' ? value.reconcileOnly : null }
            let summary: Record<string, unknown> | null = null
            try {
              const data = await response.clone().json()
              if (data && typeof data === 'object') summary = {
                projectId: data.projectId, projectName: data.projectName, importedAt: data.importedAt, projectCreated: data.projectCreated,
                itemsCreated: data.itemsCreated, unitsAdded: data.unitsAdded, unitsUpdated: data.unitsUpdated,
                unitsRemoved: data.unitsRemoved, transfersCreated: data.transfersCreated, unitsSkipped: data.unitsSkipped
              }
            } catch { /* preserve the actual response and record null */ }
            observations.push({ request, summary })
          }
        } catch { /* preserve the actual response if observation is unavailable */ }
        return response
      }
    }, source)
    controlsInstalled = true
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    const projectRow = desktop.page.getByRole('row').filter({ hasText: 'Alpha' })
    await expect(projectRow).toBeVisible()
    await projectRow.hover()
    await projectRow.getByTitle('Start handover for this project', { exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'New handover', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('combobox').first()).toHaveText('Alpha')
    const alphaRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="RC-ALPHA"]') })
    await expect(alphaRow.getByRole('cell').nth(2).locator('input')).toHaveValue('2026-10-01')
    await expect(alphaRow.getByRole('cell').nth(3).locator('input')).toHaveValue('Alpha original remarks')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })).toHaveCount(3)
    const offset = desktop.service.requests.length
    await desktop.page.getByRole('button', { name: 'Import filled-in', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'Import complete — Alpha', exact: true })).toBeVisible()
    await expect(desktop.page.getByText('Units updated (audit / remarks): 1', { exact: false })).toBeVisible()
    await expect(desktop.page.getByText(/Needs your attention: 3/)).toBeVisible()
    await expect(desktop.page.locator('li').filter({ hasText: 'RC-BETA' })).toContainText(/another project \(Beta\)/)
    await expect(desktop.page.locator('li').filter({ hasText: 'RC-NEW' })).toContainText(/Not in the system/)
    await expect(desktop.page.locator('li').filter({ hasText: 'Ear Muffs (no serial)' })).toContainText(/quantity \(1\) not reconciled/)
    await expect(alphaRow.getByRole('cell').nth(2).locator('input')).toHaveValue('2026-11-05')
    await expect(alphaRow.getByRole('cell').nth(3).locator('input')).toHaveValue('Checked on site')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })).toHaveCount(3)
    await expect(desktop.page.locator('input[value="RC-BETA"]')).toHaveCount(0)
    await expect(desktop.page.locator('input[value="RC-NEW"]')).toHaveCount(0)

    const after = await publicState()
    assert.deepEqual(after, { ...before, units: before.units.map((unit) => unit.id === fixture.alphaUnit.id
      ? { ...unit, auditDate: '2026-11-05', remarks: 'Checked on site' } : unit) },
    'handover reconcile-only import must update only Alpha audit and remarks without changing any other public inventory or history')
    assert.deepEqual(after.units.find((unit) => unit.id === fixture.betaUnit.id), before.units.find((unit) => unit.id === fixture.betaUnit.id))
    assert.equal(after.items.some((item) => item.name === 'Unregistered kit'), false)
    assert.equal(after.units.some((unit) => unit.serialId === 'RC-NEW'), false)
    assert.deepEqual(after.units.filter((unit) => unit.serialId === null).map((unit) => unit.id).sort((a, b) => a - b),
      fixture.manual.map((unit) => unit.id).sort((a, b) => a - b), 'manual quantity1 in the sheet must retain all three existing manual identities')
    assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'), sourceHash)
    const observed = await desktop.electron.evaluate(() => {
      const controls = Reflect.get(globalThis, '__diginextReconcileOnlyExternalControls')
      return { pickerCalls: controls.pickerCalls, observations: controls.observations }
    })
    assert.deepEqual(observed, { pickerCalls: 1, observations: [{
      request: { method: 'POST', path: '/v1/workbooks/import', fileName: 'Inventory - Alpha.xlsx',
        expectedProjectId: fixture.alpha.id, reconcileOnly: true },
      summary: { projectId: fixture.alpha.id, projectName: 'Alpha', importedAt: '2026-11-05T10:00:00.000Z', projectCreated: false,
        itemsCreated: 0, unitsAdded: 0, unitsUpdated: 1, unitsRemoved: 0, transfersCreated: 0, unitsSkipped: 3 }
    }] }, 'the real native import must send reconcile-only options and expose the independently specified literal summary')
    const imports = desktop.service.requests.slice(offset).filter((request) => request.method === 'POST' && request.path === '/v1/workbooks/import')
    assert.equal(imports.length, 1)
    assert.equal(imports[0].bearer, true)
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (controlsInstalled) await desktop.electron.evaluate(({ dialog }) => {
        const controls = Reflect.get(globalThis, '__diginextReconcileOnlyExternalControls')
        globalThis.fetch = controls.fetch
        dialog.showOpenDialog = controls.picker
        Reflect.deleteProperty(globalThis, '__diginextReconcileOnlyExternalControls')
      })
    } finally { await desktop.cleanup() }
  }
})

test('native handover report export exposes a real filesystem failure and retries into a reopened workbook without changing saved state', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let controlsInstalled = false
  let obstructionPath: string | undefined
  let obstructionCreated = false
  const publicState = () => desktop.page.evaluate(async () => {
    const [projects, items, units, transfers, handovers] = await Promise.all([
      window.api.projects.list(), window.api.items.list(), window.api.itemUnits.list(),
      window.api.transfers.list(), window.api.handovers.list()
    ])
    return { projects, items, units, transfers, handovers }
  })
  const rowWith = (sheet: ExcelJS.Worksheet, column: number, text: string): ExcelJS.Row => {
    let found: ExcelJS.Row | undefined
    sheet.eachRow((row) => { if (!found && row.getCell(column).text === text) found = row })
    assert.ok(found, `reopened handover report must contain ${text}`)
    return found
  }
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const source = await window.api.projects.create({ name: 'Report failure source', location: null, updatedBy: null, lastUpdatedDate: null })
      const destination = await window.api.projects.create({ name: 'Report failure destination', location: null, updatedBy: null, lastUpdatedDate: null })
      const harness = await window.api.items.create({ category: 'Safety Related Items', name: 'Body Harness', initialStock: 0 })
      const earMuffs = await window.api.items.create({ category: 'Safety Related Items', name: 'Ear Muffs', initialStock: 0 })
      const returned = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'RF-RETURN', assignedProjectId: source.id,
        status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const transferred = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'RF-TRANSFER', assignedProjectId: source.id,
        status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const manual: ItemUnitWithDetails[] = []
      for (let index = 0; index < 2; index++) manual.push(await window.api.itemUnits.create({ ...({ itemId: earMuffs.id, serialId: null,
        assignedProjectId: source.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } }))
      return { source, destination, returned, transferred, manual }
    })
    const input: HandoverInput = {
      projectId: fixture.source.id, handoverDate: '2026-11-05', handedOverBy: 'QA sender', receivedBy: 'QA receiver',
      notes: 'Filesystem export recovery', signatureRef: null,
      items: [
        { itemUnitId: fixture.returned.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null },
        { itemUnitId: fixture.transferred.id, condition: 'Good', action: HANDOVER_ACTIONS.transfer, transferProjectId: fixture.destination.id },
        ...fixture.manual.map((unit) => ({ itemUnitId: unit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }))
      ]
    }
    const session = await signInTestAccount(desktop.email, desktop.password)
    desktop.protectSecret(session.token)
    input.movement = (await movementFixtures(() => desktop.page.evaluate(() => window.api.itemUnits.list())).object('/v1/handovers', 'POST', input) as HandoverInput).movement
    const created = await fetch(`${desktop.service.url}/v1/handovers`, { method: 'POST',
      headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input), signal: AbortSignal.timeout(15_000) })
    assert.equal(created.status, 201, 'the export fixture must be a real successfully recorded public handover')
    const handover: Handover = await created.json()
    assert.ok(Number.isSafeInteger(handover.id) && handover.id > 0)
    assert.equal(handover.items.length, 4)
    const { items: recorded, evidence: _evidence, ...header } = handover
    assert.deepEqual(header, { id: handover.id, projectId: fixture.source.id, projectName: 'Report failure source',
      handoverDate: '2026-11-05', handedOverBy: 'QA sender', receivedBy: 'QA receiver',
      notes: 'Filesystem export recovery', signatureRef: null })
    for (const item of recorded) assert.equal(item.condition, 'Good')
    const before = await publicState()
    assert.deepEqual(before.projects.find((project) => project.id === fixture.source.id), { ...fixture.source, status: 'completed' })
    assert.deepEqual(before.projects.find((project) => project.id === fixture.destination.id), fixture.destination)
    assert.deepEqual(before.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)),
      [{ name: 'Body Harness', stock: 2 }, { name: 'Ear Muffs', stock: 2 }])
    assert.equal(before.units.length, 4)
    for (const id of [fixture.returned.id, ...fixture.manual.map((unit) => unit.id)]) {
      assert.equal(before.units.find((unit) => unit.id === id)?.assignedProjectId, null)
      assert.equal(before.units.find((unit) => unit.id === id)?.status, 'Available')
    }
    assert.equal(before.units.find((unit) => unit.id === fixture.transferred.id)?.assignedProjectId, fixture.destination.id)
    assert.equal(before.units.find((unit) => unit.id === fixture.transferred.id)?.status, 'In Use')
    assert.equal(before.transfers.length, 1)
    assert.equal(before.transfers[0].serialId, 'RF-TRANSFER')
    assert.equal(before.transfers[0].fromProjectId, fixture.source.id)
    assert.equal(before.transfers[0].toProjectId, fixture.destination.id)
    assert.deepEqual(before.handovers, [handover])

    const documents = await desktop.electron.evaluate(({ app }) => app.getPath('documents'))
    assert.equal(documents, join(desktop.profile, '..', 'documents'), 'only this desktop instance owns the export Documents path')
    const directory = join(documents, 'Diginext Inventory Exports')
    const fileName = 'Handover - Report failure source - 2026-11-05.xlsx'
    const target = join(directory, fileName)
    assert.equal(existsSync(target), false)
    mkdirSync(directory, { recursive: true })
    mkdirSync(target)
    obstructionPath = target
    obstructionCreated = true
    assert.equal(statSync(target).isDirectory(), true)
    assert.deepEqual(readdirSync(target), [], 'the external write obstruction must be an owned empty directory')
    const exportPath = `/v1/workbooks/handovers/${handover.id}`
    await desktop.electron.evaluate(({ dialog }, wantedPath) => {
      const requests: { method: string; path: string; status: number }[] = []
      const controls = { fetch: globalThis.fetch, save: dialog.showSaveDialog, saveSync: dialog.showSaveDialogSync, saveDialogCalls: 0, requests }
      Reflect.set(globalThis, '__diginextHandoverFsExternalControls', controls)
      dialog.showSaveDialog = async () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
      dialog.showSaveDialogSync = () => { controls.saveDialogCalls++; throw new Error('Native save dialog is prohibited.') }
      globalThis.fetch = async (...args: Parameters<typeof globalThis.fetch>) => {
        const response = await controls.fetch(...args)
        try {
          const [input, init] = args
          const url = new URL(input instanceof Request ? input.url : String(input))
          const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
          if (url.pathname === wantedPath && method === 'POST') requests.push({ method, path: url.pathname, status: response.status })
        } catch { /* observation must not change the actual response */ }
        return response
      }
    }, exportPath)
    controlsInstalled = true
    const external = () => desktop.electron.evaluate(() => {
      const controls = Reflect.get(globalThis, '__diginextHandoverFsExternalControls')
      return { requests: controls.requests, saveDialogCalls: controls.saveDialogCalls }
    })
    await desktop.page.getByRole('button', { name: 'Handovers', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'Handover Records', exact: true })).toBeVisible()
    const record = desktop.page.getByRole('button').filter({ hasText: 'Report failure source' }).filter({ hasText: 'Date: 2026-11-05' })
    await expect(record).toHaveCount(1)
    await record.click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'RF-RETURN' })).toContainText('Return to stock')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'RF-TRANSFER' })).toContainText('Report failure destination')
    const download = record.locator('..').getByTitle('Download to Excel', { exact: true })
    await expect(download).toBeEnabled()
    const offset = desktop.service.requests.length
    await download.click()
    const settledToast = desktop.page.locator('[data-sonner-toast]').filter({ hasText: /Export failed|Handover exported/ })
    await expect(settledToast).toHaveCount(1, { timeout: 30_000 })
    await expect(settledToast).toBeVisible()
    assert.equal(await settledToast.locator('[data-title]').textContent(), 'Export failed',
      'a real handover workbook write failure must not report successful export')
    await expect(settledToast.locator('[data-description]')).toContainText(/EISDIR|illegal operation on a directory|is a directory/i)
    assert.deepEqual(await external(), { requests: [{ method: 'POST', path: exportPath, status: 200 }], saveDialogCalls: 0 },
      'the actual handover workbook must be fetched successfully before the real filesystem write fails')
    await expect(desktop.page.getByText('Handover exported', { exact: true })).toHaveCount(0)
    await expect(desktop.page.getByText(target, { exact: true })).toHaveCount(0)
    assert.equal(statSync(target).isDirectory(), true, 'the failed export must leave the owned obstruction as a directory, never a workbook')
    assert.deepEqual(readdirSync(target), [])
    assert.deepEqual(readdirSync(directory), [fileName], 'a non-busy write failure must not invent a timestamped fallback export')
    assert.deepEqual(await publicState(), before, 'failed report export must leave all saved public inventory and handover state unchanged')
    await expect(download).toBeEnabled()
    const firstRequests = desktop.service.requests.slice(offset).filter((request) => request.method === 'POST' && request.path === exportPath)
    assert.equal(firstRequests.length, 1)
    assert.equal(firstRequests[0].bearer, true)
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)

    rmdirSync(target)
    obstructionCreated = false
    assert.equal(existsSync(target), false)
    await download.click()
    const successToast = desktop.page.locator('[data-sonner-toast]').filter({ has: desktop.page.getByText('Handover exported', { exact: true }) })
    await expect(successToast).toBeVisible({ timeout: 30_000 })
    await expect(successToast.getByText(target, { exact: true })).toBeVisible()
    await expect(download).toBeEnabled()
    assert.equal(statSync(target).isFile(), true, 'successful retry must create a real workbook file at the exact fixed path')
    assert.ok(statSync(target).size > 0)
    assert.deepEqual(readdirSync(directory), [fileName])
    const report = new ExcelJS.Workbook()
    await report.xlsx.readFile(target)
    const sheet = report.getWorksheet('Handover Report')
    assert.ok(sheet)
    assert.equal(sheet.getCell('D6').text, 'Report failure source')
    assert.equal(sheet.getCell('D7').text, 'QA sender')
    assert.equal(sheet.getCell('D8').text, 'QA receiver')
    assert.equal(sheet.getCell('D9').text, 'Filesystem export recovery')
    assert.equal(sheet.getCell('G6').text, '2026-11-05')
    assert.equal(rowWith(sheet, 4, 'Body Harness').getCell(5).value, 2)
    assert.equal(rowWith(sheet, 4, 'Ear Muffs').getCell(5).value, 2)
    const returned = rowWith(sheet, 6, 'RF-RETURN')
    assert.equal(returned.getCell(13).text, 'Return to stock')
    assert.equal(returned.getCell(12).text, 'Good')
    const transferred = rowWith(sheet, 6, 'RF-TRANSFER')
    assert.equal(transferred.getCell(13).text, 'Transfer to another project')
    assert.equal(transferred.getCell(14).text, 'Report failure destination')
    assert.equal(transferred.getCell(12).text, 'Good')
    const manualRows: ExcelJS.Row[] = []
    sheet.eachRow((row) => { if (row.getCell(4).text === 'Ear Muffs' && row.getCell(13).text === 'Return to stock') manualRows.push(row) })
    assert.equal(manualRows.length, 2)
    for (const row of manualRows) {
      assert.equal(row.getCell(6).text, '')
      assert.equal(row.getCell(12).text, 'Good')
      assert.equal(row.getCell(11).text, '2026-11-05')
    }
    assert.deepEqual(await publicState(), before, 'successful report retry must not change saved inventory or handover history')
    assert.deepEqual(await external(), { requests: [
      { method: 'POST', path: exportPath, status: 200 }, { method: 'POST', path: exportPath, status: 200 }
    ], saveDialogCalls: 0 })
    const requests = desktop.service.requests.slice(offset).filter((request) => request.method === 'POST' && request.path === exportPath)
    assert.equal(requests.length, 2)
    assert.equal(requests.every((request) => request.bearer), true)
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (controlsInstalled) await desktop.electron.evaluate(({ dialog }) => {
        const controls = Reflect.get(globalThis, '__diginextHandoverFsExternalControls')
        globalThis.fetch = controls.fetch
        dialog.showSaveDialog = controls.save
        dialog.showSaveDialogSync = controls.saveSync
        Reflect.deleteProperty(globalThis, '__diginextHandoverFsExternalControls')
      })
    } finally {
      try {
        if (obstructionCreated && obstructionPath && existsSync(obstructionPath) && statSync(obstructionPath).isDirectory() && readdirSync(obstructionPath).length === 0) {
          rmdirSync(obstructionPath)
        }
      } finally { await desktop.cleanup() }
    }
  }
})

test('native handover closeout rolls back a late transaction failure retains form choices and retries identical input before report export', { timeout: 300_000 }, async () => {
  const desktop = await launchTestDesktop()
  const suffix = randomUUID().replaceAll('-', '')
  const sequence = `qa_closeout_seq_${suffix}`
  const faultFunction = `qa_closeout_fn_${suffix}`
  const faultTrigger = `qa_closeout_trigger_${suffix}`
  let faultInstalled = false
  let controlsInstalled = false
  const removeFault = async () => {
    if (!faultInstalled) return
    await desktop.database.db.exec(`DROP TRIGGER IF EXISTS "${faultTrigger}" ON projects; DROP FUNCTION IF EXISTS "${faultFunction}"();`)
    faultInstalled = false
  }
  const publicState = () => desktop.page.evaluate(async () => {
    const [projects, items, units, transfers, handovers] = await Promise.all([
      window.api.projects.list(), window.api.items.list(), window.api.itemUnits.list(),
      window.api.transfers.list(), window.api.handovers.list()
    ])
    return { projects, items, units: [...units].sort((a, b) => a.id - b.id), transfers, handovers }
  })
  const rowWith = (sheet: ExcelJS.Worksheet, column: number, text: string): ExcelJS.Row => {
    let found: ExcelJS.Row | undefined
    sheet.eachRow((row) => { if (!found && row.getCell(column).text === text) found = row })
    assert.ok(found, `reopened atomic-closeout report must contain ${text}`)
    return found
  }
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const source = await window.api.projects.create({ name: 'Closeout failure source', location: null, updatedBy: null, lastUpdatedDate: null })
      const destination = await window.api.projects.create({ name: 'Closeout failure destination', location: null, updatedBy: null, lastUpdatedDate: null })
      const harness = await window.api.items.create({ category: 'Safety Related Items', name: 'Body Harness', initialStock: 0 })
      const earMuffs = await window.api.items.create({ category: 'Safety Related Items', name: 'Ear Muffs', initialStock: 0 })
      const returned = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'SAVE-RETURN', assignedProjectId: source.id,
        status: 'In Use', auditDate: '2026-10-01', remarks: 'Before return', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const transferred = await window.api.itemUnits.create({ ...({ itemId: harness.id, serialId: 'SAVE-TRANSFER', assignedProjectId: source.id,
        status: 'In Use', auditDate: '2026-10-02', remarks: 'Before transfer', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const manual: ItemUnitWithDetails[] = []
      for (let index = 0; index < 2; index++) manual.push(await window.api.itemUnits.create({ ...({ itemId: earMuffs.id, serialId: null,
        assignedProjectId: source.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } }))
      return { source, destination, harness, returned, transferred, manual }
    })
    for (const id of [fixture.source.id, fixture.destination.id, fixture.harness.id, fixture.returned.id,
      fixture.transferred.id, ...fixture.manual.map((unit) => unit.id)]) assert.ok(Number.isSafeInteger(id) && id > 0)
    const before = await publicState()
    assert.equal(before.projects.length, 2)
    assert.equal(before.projects.every((project) => project.status === 'active'), true)
    assert.deepEqual(before.items.map((item) => ({ name: item.name, stock: item.initialStock })).sort((a, b) => a.name.localeCompare(b.name)),
      [{ name: 'Body Harness', stock: 2 }, { name: 'Ear Muffs', stock: 2 }])
    assert.equal(before.units.length, 4)
    assert.equal(before.units.every((unit) => unit.assignedProjectId === fixture.source.id && unit.status === 'In Use'), true)
    assert.deepEqual(before.transfers, [])
    assert.deepEqual(before.handovers, [])
    const documents = await desktop.electron.evaluate(({ app }) => app.getPath('documents'))
    assert.equal(documents, join(desktop.profile, '..', 'documents'))
    assert.deepEqual(readdirSync(documents), [])
    const reportPath = join(documents, 'Diginext Inventory Exports', 'Handover - Closeout failure source - 2026-11-05.xlsx')

    // SQL controls only this schema's owned late fault. Prerequisite reads
    // qualify the control, while all application state is checked publicly.
    await desktop.database.db.exec(`
      CREATE SEQUENCE "${sequence}" START 1;
      CREATE FUNCTION "${faultFunction}"() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE saved_id integer;
      BEGIN
        SELECT id INTO saved_id FROM handovers
          WHERE project_id = ${fixture.source.id} AND handover_date = '2026-11-05'
            AND handed_over_by = 'QA sender' AND received_by = 'QA receiver'
            AND notes = 'Atomic closeout retry' AND signature_ref IS NULL;
        IF saved_id IS NULL
          OR (SELECT COUNT(*) FROM handovers WHERE project_id = ${fixture.source.id}) <> 1
          OR (SELECT COUNT(*) FROM handover_items WHERE handover_id = saved_id) <> 4
          OR NOT EXISTS (SELECT 1 FROM handover_items WHERE handover_id = saved_id
            AND item_unit_id = ${fixture.returned.id} AND condition = 'Good'
            AND action = 'Return to stock' AND transfer_project_id IS NULL)
          OR NOT EXISTS (SELECT 1 FROM handover_items WHERE handover_id = saved_id
            AND item_unit_id = ${fixture.transferred.id} AND condition = 'Good'
            AND action = 'Transfer to another project' AND transfer_project_id = ${fixture.destination.id})
          OR (SELECT COUNT(*) FROM handover_items WHERE handover_id = saved_id
            AND item_unit_id IN (${fixture.manual.map((unit) => unit.id).join(',')})
            AND condition = 'Good' AND action = 'Return to stock' AND transfer_project_id IS NULL) <> 2
          OR NOT EXISTS (SELECT 1 FROM item_units WHERE id = ${fixture.returned.id}
            AND status = 'Available' AND assigned_project_id IS NULL AND serial_id = 'SAVE-RETURN-CHECKED'
            AND audit_date = '2026-11-05' AND remarks = 'Checked return')
          OR NOT EXISTS (SELECT 1 FROM item_units WHERE id = ${fixture.transferred.id}
            AND status = 'In Use' AND assigned_project_id = ${fixture.destination.id} AND serial_id = 'SAVE-TRANSFER'
            AND audit_date = '2026-11-05' AND remarks = 'Checked transfer')
          OR (SELECT COUNT(*) FROM item_units WHERE id IN (${fixture.manual.map((unit) => unit.id).join(',')})
            AND status = 'Available' AND assigned_project_id IS NULL AND serial_id IS NULL
            AND audit_date IS NULL AND remarks IS NULL) <> 2
          OR (SELECT COUNT(*) FROM transfers WHERE from_project_id = ${fixture.source.id}
            AND to_project_id = ${fixture.destination.id} AND item_id = ${fixture.harness.id}
            AND serial_id = 'SAVE-TRANSFER' AND qty = 1 AND date = '2026-11-05'
            AND transferred_by = 'QA sender' AND authorized_by = 'QA receiver'
            AND notes = 'Handover transfer' AND status = 'Completed') <> 1 THEN
          RAISE EXCEPTION 'owned closeout fault prerequisites missing' USING ERRCODE = 'P0001';
        END IF;
        PERFORM nextval('${sequence}');
        RAISE EXCEPTION 'owned closeout fault after all actions' USING ERRCODE = 'P0001';
        RETURN NEW;
      END $$;
      CREATE TRIGGER "${faultTrigger}" AFTER UPDATE OF status ON projects FOR EACH ROW
        WHEN (OLD.id = ${fixture.source.id} AND OLD.status = 'active' AND NEW.status = 'completed')
        EXECUTE FUNCTION "${faultFunction}"();
    `)
    faultInstalled = true
    assert.equal((await desktop.database.db.queryOne(`SELECT is_called FROM "${sequence}"`))?.is_called, false)
    await desktop.electron.evaluate(() => {
      const records: { method: string; path: string; status: number; bodySha256: string | null; byteLength: number | null;
        error: { error: string } | null }[] = []
      const controls = { fetch: globalThis.fetch, records }
      Reflect.set(globalThis, '__diginextCloseoutTxExternalControls', controls)
      globalThis.fetch = async (...args: Parameters<typeof globalThis.fetch>) => {
        const response = await controls.fetch(...args)
        try {
          const [input, init] = args
          const url = new URL(input instanceof Request ? input.url : String(input))
          const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
          if (url.pathname === '/v1/handovers' && method === 'POST') {
            let bodySha256: string | null = null
            let byteLength: number | null = null
            try {
              if (typeof init?.body === 'string') {
                const bytes = new TextEncoder().encode(init.body)
                const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes)
                bodySha256 = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
                byteLength = bytes.byteLength
              }
            } catch { /* missing observation must not change application behavior */ }
            let error: { error: string } | null = null
            if (response.status === 503) {
              try {
                const data = await response.clone().json()
                if (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 1 &&
                    data.error === 'Inventory service is unavailable. Try again shortly.') error = { error: data.error }
              } catch { /* record null, never substitute the actual response */ }
            }
            records.push({ method, path: url.pathname, status: response.status, bodySha256, byteLength, error })
          }
        } catch { /* return the actual response even when observation is unavailable */ }
        return response
      }
    })
    controlsInstalled = true
    const observed = () => desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextCloseoutTxExternalControls').records)
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    const sourceRow = desktop.page.getByRole('row').filter({ hasText: 'Closeout failure source' })
    await expect(sourceRow).toBeVisible()
    await sourceRow.hover()
    await sourceRow.getByTitle('Start handover for this project', { exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'New handover', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('combobox').first()).toHaveText('Closeout failure source')
    await desktop.page.getByLabel('Date', { exact: true }).fill('2026-11-05')
    await desktop.page.getByLabel('Handed over by', { exact: true }).fill('QA sender')
    await desktop.page.getByLabel('Received by', { exact: true }).fill('QA receiver')
    await desktop.page.getByLabel('Notes', { exact: true }).fill('Atomic closeout retry')
    const returnedRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="SAVE-RETURN"]') })
    await returnedRow.getByRole('cell').nth(2).locator('input').fill('2026-11-05')
    await returnedRow.getByRole('cell').nth(3).locator('input').fill('Checked return')
    await returnedRow.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
    await returnedRow.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Return to stock', exact: true }).click()
    await returnedRow.getByRole('cell').nth(1).locator('input').fill('SAVE-RETURN-CHECKED')
    const checkedRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="SAVE-RETURN-CHECKED"]') })
    const transferredRow = desktop.page.getByRole('row').filter({ has: desktop.page.locator('input[value="SAVE-TRANSFER"]') })
    await transferredRow.getByRole('cell').nth(2).locator('input').fill('2026-11-05')
    await transferredRow.getByRole('cell').nth(3).locator('input').fill('Checked transfer')
    await transferredRow.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
    await transferredRow.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Transfer to another project', exact: true }).click()
    await transferredRow.getByRole('combobox').nth(2).click()
    await desktop.page.getByRole('option', { name: 'Closeout failure destination', exact: true }).click()
    const manualRows = desktop.page.getByRole('row').filter({ hasText: 'Ear Muffs' })
    await expect(manualRows).toHaveCount(2)
    for (const row of await manualRows.all()) {
      await row.getByRole('combobox').nth(0).click()
      await desktop.page.getByRole('option', { name: 'Good', exact: true }).click()
      await row.getByRole('combobox').nth(1).click()
      await desktop.page.getByRole('option', { name: 'Return to stock', exact: true }).click()
    }
    await fillMovementFixture(desktop.page.getByRole('region', { name: 'Handover movement', exact: true }))
    const submit = desktop.page.getByRole('button', { name: 'Record handover & complete project', exact: true })
    const offset = desktop.service.requests.length
    await submit.click()
    const settledToast = desktop.page.locator('[data-sonner-toast]').filter({ hasText: /Handover not completed|Handover recorded/ })
    await expect(settledToast).toHaveCount(1, { timeout: 30_000 })
    assert.equal(await settledToast.locator('[data-title]').textContent(), 'Handover not completed',
      'a late failed closeout must not report a recorded handover')
    const description = await settledToast.locator('[data-description]').innerText()
    assert.match(description, /^Handover failed: /)
    assert.equal(description.replace(/^Handover failed: /, '').replace(/^Error invoking remote method '[^']+': Error: /, ''),
      'Inventory service is unavailable. Check your connection and try again.',
      'closeout errors must expose only the safe client reason, never SQL or fault diagnostics')
    await expect(desktop.page.locator('main').getByText(/^Handover failed:/)).toBeVisible()
    const first = await observed()
    assert.equal(first.length, 1)
    assert.equal(first[0].status, 503)
    assert.deepEqual(first[0].error, { error: 'Inventory service is unavailable. Try again shortly.' })
    assert.match(first[0].bodySha256 ?? '', /^[a-f0-9]{64}$/)
    assert.ok(typeof first[0].byteLength === 'number' && first[0].byteLength > 0)
    const marker = await desktop.database.db.queryOne(`SELECT last_value, is_called FROM "${sequence}"`)
    assert.equal(marker?.is_called, true, 'the owned fault must activate only after every earlier closeout consequence exists')
    assert.equal(Number(marker?.last_value), 1, 'the qualified late fault must have activated exactly once')
    assert.deepEqual(await publicState(), before, 'the failed late closeout must roll back every public header item stock assignment metadata transfer and project change')
    await expect(desktop.page.getByText('Handover recorded', { exact: true })).toHaveCount(0)
    await expect(desktop.page.getByText('Handover recorded and project marked as completed.', { exact: true })).toHaveCount(0)
    await expect(desktop.page.getByRole('button', { name: 'Download to Excel', exact: true })).toHaveCount(0)
    assert.equal(existsSync(reportPath), false)
    assert.deepEqual(readdirSync(documents), [])
    assert.equal(desktop.service.requests.slice(offset).some((request) => request.method === 'POST' && request.path.startsWith('/v1/workbooks/')), false)
    await expect(submit).toBeEnabled()
    await expect(desktop.page.getByRole('combobox').first()).toHaveText('Closeout failure source')
    await expect(desktop.page.getByLabel('Date', { exact: true })).toHaveValue('2026-11-05')
    await expect(desktop.page.getByLabel('Handed over by', { exact: true })).toHaveValue('QA sender')
    await expect(desktop.page.getByLabel('Received by', { exact: true })).toHaveValue('QA receiver')
    await expect(desktop.page.getByLabel('Notes', { exact: true })).toHaveValue('Atomic closeout retry')
    for (const [row, remarks] of [[checkedRow, 'Checked return'], [transferredRow, 'Checked transfer']] as const) {
      await expect(row.getByRole('cell').nth(2).locator('input')).toHaveValue('2026-11-05')
      await expect(row.getByRole('cell').nth(3).locator('input')).toHaveValue(remarks)
      await expect(row.getByRole('combobox').nth(0)).toHaveText('Good')
    }
    await expect(checkedRow.getByRole('cell').nth(1).locator('input')).toHaveValue('SAVE-RETURN-CHECKED')
    await expect(transferredRow.getByRole('cell').nth(1).locator('input')).toHaveValue('SAVE-TRANSFER')
    await expect(checkedRow.getByRole('combobox').nth(1)).toHaveText('Return to stock')
    await expect(transferredRow.getByRole('combobox').nth(1)).toHaveText('Transfer to another project')
    await expect(transferredRow.getByRole('combobox').nth(2)).toHaveText('Closeout failure destination')
    await expect(manualRows).toHaveCount(2)
    for (const row of await manualRows.all()) {
      for (const column of [1, 2, 3]) await expect(row.getByRole('cell').nth(column).locator('input')).toHaveValue('')
      await expect(row.getByRole('combobox').nth(0)).toHaveText('Good')
      await expect(row.getByRole('combobox').nth(1)).toHaveText('Return to stock')
    }

    await removeFault()
    const failureToast = settledToast.filter({ has: desktop.page.getByText('Handover not completed', { exact: true }) })
    if (await failureToast.count() > 0) await failureToast.getByRole('button', { name: 'Close toast', exact: true }).click()
    await expect(failureToast).toHaveCount(0)
    // No refilling or new choices: retry the actual retained form unchanged.
    await submit.click()
    await expect(desktop.page.getByText('Handover recorded and project marked as completed.', { exact: true })).toBeVisible({ timeout: 30_000 })
    const requests = await observed()
    assert.equal(requests.length, 2)
    assert.equal(requests[1].status, 201)
    assert.equal(requests[1].error, null)
    assert.equal(requests[1].bodySha256, first[0].bodySha256, 'retry must send exactly the same real POST body bytes')
    assert.equal(requests[1].byteLength, first[0].byteLength)
    const after = await publicState()
    assert.deepEqual(after.projects, before.projects.map((project) => project.id === fixture.source.id ? { ...project, status: 'completed' } : project))
    assert.deepEqual(after.items, before.items)
    assert.deepEqual(after.units, before.units.map((unit) => unit.id === fixture.returned.id
      ? { ...unit, movementRevision: 2, serialId: 'SAVE-RETURN-CHECKED', assignedProjectId: null, status: 'Available', projectName: null,
        auditDate: '2026-11-05', remarks: 'Checked return' }
      : unit.id === fixture.transferred.id
        ? { ...unit, movementRevision: 2, assignedProjectId: fixture.destination.id, projectName: fixture.destination.name, status: 'In Use',
          auditDate: '2026-11-05', remarks: 'Checked transfer' }
        : { ...unit, movementRevision: 2, assignedProjectId: null, projectName: null, status: 'Available' }),
    'successful retry must persist exactly the intended unit identities actions and edited metadata once')
    assert.equal(after.handovers.length, 1)
    const saved = after.handovers[0]
    assert.ok(Number.isSafeInteger(saved.id) && saved.id > 0)
    const { items: recorded, evidence: _evidence, ...header } = saved
    assert.deepEqual(header, { id: saved.id, projectId: fixture.source.id, projectName: fixture.source.name,
      handoverDate: '2026-11-05', handedOverBy: 'QA sender', receivedBy: 'QA receiver', notes: 'Atomic closeout retry', signatureRef: null })
    assert.equal(recorded.length, 4)
    assert.equal(new Set(recorded.map((item) => item.id)).size, 4)
    for (const item of recorded) { assert.equal(item.handoverId, saved.id); assert.equal(item.condition, 'Good') }
    assert.deepEqual(recorded.map((item) => ({ unit: item.itemUnitId, serial: item.serialId, action: item.action,
      destination: item.transferProjectId, destinationName: item.transferProjectName })).sort((a, b) => a.unit - b.unit), [
      { unit: fixture.returned.id, serial: 'SAVE-RETURN-CHECKED', action: 'Return to stock', destination: null, destinationName: null },
      { unit: fixture.transferred.id, serial: 'SAVE-TRANSFER', action: 'Transfer to another project', destination: fixture.destination.id, destinationName: fixture.destination.name },
      ...fixture.manual.map((unit) => ({ unit: unit.id, serial: null, action: 'Return to stock', destination: null, destinationName: null }))
    ].sort((a, b) => a.unit - b.unit))
    assert.equal(after.transfers.length, 1)
    const transfer = after.transfers[0]
    assert.ok(Number.isSafeInteger(transfer.id) && transfer.id > 0)
    assert.deepEqual(transfer, { id: transfer.id, date: '2026-11-05', itemId: fixture.harness.id, serialId: 'SAVE-TRANSFER', qty: 1,
      fromProjectId: fixture.source.id, toProjectId: fixture.destination.id, transferredBy: 'QA sender', authorizedBy: 'QA receiver',
      notes: 'Handover transfer', status: 'Completed' })
    assert.equal(Number((await desktop.database.db.queryOne(`SELECT last_value FROM "${sequence}"`))?.last_value), 1)
    const saves = desktop.service.requests.slice(offset).filter((request) => request.method === 'POST' && request.path === '/v1/handovers')
    assert.equal(saves.length, 2)
    assert.equal(saves.every((request) => request.bearer && !request.privilegedHeader), true)
    assert.equal(desktop.service.requests.slice(offset).some((request) => request.method === 'POST' && request.path.startsWith('/v1/workbooks/')), false)
    assert.equal(existsSync(reportPath), false, 'successful closeout must offer export without pretending it already wrote a workbook')
    await desktop.page.getByRole('button', { name: 'Download to Excel', exact: true }).click()
    await expect(desktop.page.getByText('Handover exported', { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(desktop.page.getByText(reportPath, { exact: true })).toBeVisible()
    assert.equal(statSync(reportPath).isFile(), true)
    assert.ok(statSync(reportPath).size > 0)
    const report = new ExcelJS.Workbook()
    await report.xlsx.readFile(reportPath)
    const sheet = report.getWorksheet('Handover Report')
    assert.ok(sheet)
    assert.equal(sheet.getCell('D6').text, 'Closeout failure source')
    assert.equal(sheet.getCell('D7').text, 'QA sender')
    assert.equal(sheet.getCell('D8').text, 'QA receiver')
    assert.equal(sheet.getCell('D9').text, 'Atomic closeout retry')
    assert.equal(sheet.getCell('G6').text, '2026-11-05')
    assert.equal(rowWith(sheet, 4, 'Body Harness').getCell(5).value, 2)
    assert.equal(rowWith(sheet, 4, 'Ear Muffs').getCell(5).value, 2)
    assert.equal(rowWith(sheet, 6, 'SAVE-RETURN-CHECKED').getCell(13).text, 'Return to stock')
    const transferred = rowWith(sheet, 6, 'SAVE-TRANSFER')
    assert.equal(transferred.getCell(13).text, 'Transfer to another project')
    assert.equal(transferred.getCell(14).text, 'Closeout failure destination')
    const manuals: ExcelJS.Row[] = []
    sheet.eachRow((row) => { if (row.getCell(4).text === 'Ear Muffs' && row.getCell(13).text === 'Return to stock') manuals.push(row) })
    assert.equal(manuals.length, 2)
    for (const row of manuals) { assert.equal(row.getCell(6).text, ''); assert.equal(row.getCell(12).text, 'Good') }
    assert.deepEqual(await publicState(), after, 'normal report export must not change the recovered closeout state')
    const exports = desktop.service.requests.slice(offset).filter((request) => request.method === 'POST' && request.path === `/v1/workbooks/handovers/${saved.id}`)
    assert.equal(exports.length, 1)
    assert.equal(exports[0].bearer, true)
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false)
  } catch (error) { throw desktop.redact(error) } finally {
    try {
      if (controlsInstalled) await desktop.electron.evaluate(() => {
        const controls = Reflect.get(globalThis, '__diginextCloseoutTxExternalControls')
        globalThis.fetch = controls.fetch
        Reflect.deleteProperty(globalThis, '__diginextCloseoutTxExternalControls')
      })
    } finally { try { await removeFault() } finally { await desktop.cleanup() } }
  }
})
