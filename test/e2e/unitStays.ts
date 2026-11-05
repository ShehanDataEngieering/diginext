import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { utils, write } from 'xlsx'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native assigned unit exposes actual event history in unit and project views after restart', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const project = await window.api.projects.create({ name: 'Equipment site 12', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'History drill', initialStock: 0 })
      // Public native IPC creates the assigned unit. The inspection date is
      // deliberately different: it must never become the movement Event Date.
      const input = { itemId: item.id, serialId: 'STAY-12', assignedProjectId: project.id,
        auditDate: '2026-10-01', remarks: 'Inspected separately', status: 'In Use' as const, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null,
          eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name' as const, name: 'Equipment coordinator' }, reason: '' } }
      const unit = await window.api.itemUnits.create(input)
      const saved = (await window.api.itemUnits.list({ serialId: 'STAY-12' }))[0]
      return { project, unit, saved }
    })
    assert.equal(fixture.saved.id, fixture.unit.id, 'created positive unit must be publicly retrievable')
    assert.equal(fixture.saved.assignedProjectId, fixture.project.id, 'existing assignment outcome must qualify before missing history')
    assert.equal(fixture.saved.auditDate, '2026-10-01')
    let page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'STAY-12', exact: true }) })
    await expect(row).toContainText('Equipment site 12')
    await expect(row).toContainText('In Use')
    const historyButton = row.getByRole('button', { name: 'Project stays', exact: true })
    await expect(historyButton, 'saved assigned unit must expose public movement history').toBeVisible()
    await historyButton.click()
    const history = page.getByRole('region', { name: 'Unit project stays', exact: true })
    await expect(history).toContainText('2026-11-02')
    await expect(history).toContainText('Equipment coordinator')
    await expect(history).toContainText(desktop.email)
    await expect(history).toContainText('Entry time')
    await expect(history).not.toContainText('2026-10-01')
    await page.getByRole('button', { name: 'Close unit history', exact: true }).click()
    await page.getByRole('button', { name: /^Projects/ }).click()
    await page.getByRole('button', { name: 'Equipment history at Equipment site 12', exact: true }).click()
    const projectHistory = page.getByRole('region', { name: 'Project equipment history', exact: true })
    await expect(projectHistory).toContainText('STAY-12')
    await expect(projectHistory).toContainText('2026-11-02')
    page = await desktop.restart()
    await expect(page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'STAY-12', exact: true }) }).getByRole('button', { name: 'Project stays', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Unit project stays', exact: true })).toContainText('2026-11-02')
    await expect(page.getByRole('region', { name: 'Unit project stays', exact: true })).toContainText('Equipment coordinator')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native creation edit and single return collect actual event inputs and an existing responsible account', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      await window.api.items.create({ category: 'Tools', name: 'Native event drill', initialStock: 0 })
      await window.api.projects.create({ name: 'Native A', location: null, updatedBy: null, lastUpdatedDate: null })
      await window.api.projects.create({ name: 'Native B', location: null, updatedBy: null, lastUpdatedDate: null })
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    await page.getByRole('button', { name: 'Add unit', exact: true }).click()
    let form = page.getByRole('dialog', { name: 'Add item unit', exact: true })
    await form.getByRole('combobox').nth(0).click()
    await page.getByRole('option', { name: 'Tools — Native event drill', exact: true }).click()
    await form.getByLabel('Serial / unique ID').fill('NATIVE-EVENT-12')
    await form.getByRole('combobox').nth(1).click()
    await page.getByRole('option', { name: 'Native A', exact: true }).click()
    await expect(form.getByLabel('Event date', { exact: true }), 'assigned creation must collect actual movement date independently of audit date').toBeVisible()
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-02')
    await form.getByLabel('Event order', { exact: true }).fill('1')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Original site person')
    await form.getByLabel('Audit date', { exact: true }).fill('2026-10-01')
    await form.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(form).not.toBeVisible()
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'NATIVE-EVENT-12', exact: true }) })
    await row.getByRole('button', { name: 'Edit', exact: true }).click()
    form = page.getByRole('dialog', { name: 'Edit item unit', exact: true })
    await form.getByRole('combobox').nth(1).click()
    await page.getByRole('option', { name: 'Native B', exact: true }).click()
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Event order', { exact: true }).fill('1')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Transfer person')
    await form.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expect(form).not.toBeVisible()
    await row.getByRole('button', { name: 'Transfer to…', exact: true }).click()
    form = page.getByRole('dialog', { name: 'Transfer to…', exact: true })
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Event order', { exact: true }).fill('2')
    await form.getByLabel('Assigned By', { exact: true }).selectOption('account')
    await form.getByLabel('Assigned by account', { exact: true }).selectOption({ label: desktop.email })
    await form.getByRole('button', { name: 'Transfer', exact: true }).click()
    await expect(form).not.toBeVisible()
    const unit = await page.evaluate(async () => (await window.api.itemUnits.list({ serialId: 'NATIVE-EVENT-12' }))[0])
    const history = await page.evaluate((id) => window.api.itemUnits.history(id), unit.id)
    assert.equal(history.movements.length, 3)
    assert.deepEqual(history.stays.map((s) => s.days), [1, 0])
    assert.equal(history.movements[2].assignedBy?.name, desktop.email)
    assert.equal(history.unit.assignedProjectId, null)
    await row.getByRole('button', { name: 'Project stays', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Unit project stays', exact: true })).toContainText('1 Project Days')
    await expect(page.getByRole('region', { name: 'Unit project stays', exact: true })).toContainText('0 Project Days')
  } catch (e) { throw desktop.redact(e) } finally { await desktop.cleanup() }
})

test('native project assignment bulk transfer and archive retain manual identities and dated stays', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Native bulk A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Native bulk B', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Bulk equipment', initialStock: 0 })
      const input = { itemId: item.id, assignedProjectId: null, auditDate: null, remarks: null, status: 'Available' as const, photoEvidenceRef: null }
      const serial = await window.api.itemUnits.create({ ...input, serialId: 'BULK-12' })
      const manual = await window.api.itemUnits.create({ ...input, serialId: null })
      return { a, b, serial, manual }
    })
    const page = desktop.page
    const fields = async (form: import('playwright').Locator, date: string, name: string) => {
      await form.getByLabel('Event date', { exact: true }).fill(date)
      await form.getByLabel('Event order', { exact: true }).fill('1')
      await form.getByLabel('Assigned by name', { exact: true }).fill(name)
    }
    await page.getByRole('button', { name: /^Projects/ }).click()
    let row = page.getByRole('row').filter({ has: page.getByRole('cell').filter({ hasText: /^Native bulk A/ }) })
    await row.getByRole('button', { name: 'Assign units to this project', exact: true }).click()
    let form = page.getByRole('dialog', { name: 'Assign units to Native bulk A', exact: true })
    await expect(form.getByRole('checkbox')).toHaveCount(2)
    for (const box of await form.getByRole('checkbox').all()) await box.check()
    await expect(form.getByLabel('Event date', { exact: true }), 'project assignment must collect actual movement inputs').toBeVisible()
    await fields(form, '2026-11-02', 'Assign person')
    await form.getByRole('button', { name: 'Assign (2)', exact: true }).click()
    await expect(form).not.toBeVisible()
    await row.getByRole('button', { name: 'Transfer units out of this project', exact: true }).click()
    form = page.getByRole('dialog', { name: 'Transfer units', exact: true })
    await expect(form.getByRole('checkbox')).toHaveCount(2)
    for (const box of await form.getByRole('checkbox').all()) await box.check()
    await form.getByRole('combobox').first().click()
    await page.getByRole('option', { name: 'Native bulk B', exact: true }).click()
    await fields(form, '2026-11-03', 'Transfer person')
    await form.getByRole('button', { name: 'Transfer (2)', exact: true }).click()
    await expect(form).not.toBeVisible()
    await expect(page.getByText('2 unit(s) transferred to Native bulk B', { exact: true })).toBeVisible()
    for (const close of await page.getByRole('button', { name: 'Close toast', exact: true }).all()) { if (await close.isVisible()) await close.click() }
    row = page.getByRole('row').filter({ has: page.getByRole('cell').filter({ hasText: /^Native bulk B/ }) })
    await row.getByRole('button', { name: 'Archive', exact: true }).click()
    form = page.getByRole('dialog', { name: 'Archive project', exact: true })
    await fields(form, '2026-11-04', 'Return person')
    await form.getByRole('button', { name: 'Archive project', exact: true }).click()
    await expect(form).not.toBeVisible()
    for (const id of [fixture.serial.id, fixture.manual.id]) {
      const h = await page.evaluate((unitId) => window.api.itemUnits.history(unitId), id)
      assert.equal(h.unit.assignedProjectId, null)
      assert.deepEqual(h.stays.map((s) => s.days), [1, 1], 'native project actions must retain dated separate stays')
      assert.equal(h.movements.length, 3)
    }
    const manual = await page.evaluate((id) => window.api.itemUnits.history(id), fixture.manual.id)
    assert.equal(manual.unit.serialId, null, 'manual quantity must retain its internal identity without invented Serial/ID')
  } catch (e) { throw desktop.redact(e) } finally { await desktop.cleanup() }
})


test('native workbook import and handover closeout collect event facts and expose every equipment stay', { timeout: 180_000 }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'diginext12-workbook-'))
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const project = await desktop.page.evaluate(() => window.api.projects.create({ name: 'Native workbook 12', location: null, updatedBy: null, lastUpdatedDate: null }))
    const workbook = utils.book_new()
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['Category', 'Item Name', 'Quantity', 'Serial Number', 'Initial Audit Date', 'Remarks'],
      ['Tools', 'Native saw', 1, 'NATIVE-WB-12', '01/10/2026', 'Separate inspection'],
      ['Manual', 'Native gloves', 2, '', '', 'Manual quantity']
    ]), 'Equipment')
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([
      ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', project.id], ['projectName', project.name], ['exportedAt', '1999-01-01T12:00:00Z']
    ]), '_diginext_meta')
    const path = join(directory, 'Equipment.xlsx')
    writeFileSync(path, write(workbook, { type: 'buffer', bookType: 'xlsx' }))
    await desktop.electron.evaluate(({ dialog }, filePath) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] }) }, path)
    const page = desktop.page
    await page.getByRole('button', { name: /^Projects/ }).click()
    const importForm = page.getByRole('region', { name: 'Workbook movement', exact: true })
    await expect(importForm.getByLabel('Event date', { exact: true }), 'workbook UI must collect actual movement date rather than infer from audit/export metadata').toBeVisible()
    await importForm.getByLabel('Event date', { exact: true }).fill('2026-11-02')
    await importForm.getByLabel('Assigned by name', { exact: true }).fill('Import responsible person')
    await page.getByRole('button', { name: 'Browse files', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Import complete — Native workbook 12' })).toBeVisible()
    const units = await page.evaluate((id) => window.api.itemUnits.list({ projectId: id }), project.id)
    assert.equal(units.length, 3)
    for (const unit of units) assert.equal((await page.evaluate((id) => window.api.itemUnits.history(id), unit.id)).movements[0].eventDate, '2026-11-02')
    for (const close of await page.getByRole('button', { name: 'Close toast', exact: true }).all()) { if (await close.isVisible()) await close.click() }
    await page.getByRole('row').filter({ has: page.getByRole('cell').filter({ hasText: /^Native workbook 12/ }) }).getByRole('button', { name: 'Start handover for this project', exact: true }).click()
    await page.getByLabel('Date', { exact: true }).fill('2026-11-03')
    const handover = page.getByRole('region', { name: 'Handover movement', exact: true })
    await handover.getByLabel('Assigned by name', { exact: true }).fill('Return responsible person')
    await page.getByRole('button', { name: 'Record handover & complete project', exact: true }).click()
    await expect(page.getByText('Handover recorded and project marked as completed.', { exact: true })).toBeVisible()
    for (const unit of units) {
      const h = await page.evaluate((id) => window.api.itemUnits.history(id), unit.id)
      assert.equal(h.unit.assignedProjectId, null)
      assert.equal(h.movements.length, 2, 'native closeout must append every serialized/manual return')
      assert.equal(h.stays[0].days, 1)
      assert.equal(h.movements[1].assignedBy?.name, 'Return responsible person')
    }
  } catch (e) { throw desktop.redact(e) } finally { try { await desktop.cleanup() } finally { rmSync(directory, { recursive: true, force: true }) } }
})

test('native history offers audited corrections and preserves original records after saving', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const project = await window.api.projects.create({ name: 'Correction native', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Correction drill', initialStock: 0 })
      await window.api.itemUnits.create({ itemId: item.id, serialId: 'CORRECT-12', assignedProjectId: project.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Original responsible person' }, reason: '' } })
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'CORRECT-12', exact: true }) }).getByRole('button', { name: 'Project stays', exact: true }).click()
    const region = page.getByRole('region', { name: 'Unit project stays', exact: true })
    await expect(region).toContainText('2026-11-02')
    await expect(region.getByRole('button', { name: 'Correct movement', exact: true }), 'native unit history must offer separately saved audited correction').toBeVisible()
    await region.getByRole('button', { name: 'Correct movement', exact: true }).click()
    const form = page.getByRole('group', { name: 'Audited unit correction', exact: true })
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-01')
    await form.getByLabel('Correction reason', { exact: true }).fill('Recovered original arrival record')
    await form.getByRole('button', { name: 'Save correction', exact: true }).click()
    await expect(form).not.toBeVisible()
    await region.getByText('Original records and corrections', { exact: true }).click()
    await expect(region).toContainText('Original: 2026-11-02')
    await expect(region).toContainText('Recovered original arrival record')
    await expect(region).toContainText(desktop.email)
    await expect(region).toContainText('2026-11-01')
  } catch (e) { throw desktop.redact(e) } finally { await desktop.cleanup() }
})

test('native legacy history visibly distinguishes unknown start days and incomplete totals after upgrade', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ prepareDatabase: async (db) => {
    const { migrations } = await import('../../src/main/db/migrations')
    await db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT NOW())')
    for (const migration of migrations.filter((m) => m.version >= 2 && m.version <= 6)) {
      await migration.up(db)
      await db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [migration.version, migration.name])
    }
    const project = (await db.query("INSERT INTO projects(name,status) VALUES ('Native legacy equipment','active') RETURNING id")).lastInsertRowid
    const item = (await db.query("INSERT INTO items(category,name,initial_stock) VALUES ('Legacy','Unknown arrival drill',1) RETURNING id")).lastInsertRowid
    await db.query("INSERT INTO item_units(item_id,serial_id,assigned_project_id,status,audit_date) VALUES (?,'LEGACY-12',?,'In Use','1980-01-01')", [item, project])
  } })
  try {
    await signInDesktop(desktop)
    const page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'LEGACY-12', exact: true }) }).getByRole('button', { name: 'Project stays', exact: true }).click()
    const history = page.getByRole('region', { name: 'Unit project stays', exact: true })
    await expect(history).toContainText('Start date unknown')
    await expect(history).toContainText('Unknown days')
    await expect(history).toContainText('Incomplete')
    await expect(history).toContainText('Earlier movement history is incomplete')
    await expect(history).toContainText('Unknown responsible person')
    await expect(history).not.toContainText('1980-01-01')
  } catch (e) { throw desktop.redact(e) } finally { await desktop.cleanup() }
})

test('native equipment history IPC requires sign-in and revokes authority before signed-out access', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    const deny = async () => {
      const count = desktop.service.requests.length
      const denied = await desktop.page.evaluate(async () => {
        const operations = [() => window.api.itemUnits.history(1), () => window.api.itemUnits.byProject(1),
          () => window.api.itemUnits.correct(1, { requestId: crypto.randomUUID(), expectedRevision: 0, movementId: 1, replacement: null, reason: 'Denied action' })]
        return Promise.all(operations.map(async (operation) => { try { await operation(); return 'allowed' } catch (e) { return String(e) } }))
      })
      for (const result of denied) assert.match(result, /Not authorized/, 'unit history IPC must require verified desktop session')
      assert.equal(desktop.service.requests.length, count, 'denied history IPC must stop before any service request')
    }
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await deny()
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const project = await window.api.projects.create({ name: 'Protected history', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Protected drill', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'AUTH-12', assignedProjectId: project.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Responsible person' }, reason: '' } })
      return { project, unit }
    })
    assert.equal((await desktop.page.evaluate((id) => window.api.itemUnits.history(id), fixture.unit.id)).movements.length, 1)
    assert.equal((await desktop.page.evaluate((id) => window.api.itemUnits.byProject(id), fixture.project.id)).length, 1)
    assert.ok(desktop.service.requests.every((r) => !r.privilegedHeader), 'history IPC must forward bearer identity without private service credentials')
    await desktop.page.getByRole('button', { name: 'Sign Out', exact: true }).click()
    await expect(desktop.page.getByLabel('Email', { exact: true })).toBeVisible()
    await deny()
  } catch (e) { throw desktop.redact(e) } finally { await desktop.cleanup() }
})

test('native failed movement retains exact retry input and a delayed real list refresh cannot erase its error', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Retry equipment A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Retry equipment B', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Retry drill', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'RETRY-12', assignedProjectId: a.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Original person' }, reason: '' } })
      return { a, b, unit }
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'RETRY-12', exact: true }) })
    await expect(row).toContainText('Retry equipment A')
    const before = await page.evaluate((id) => window.api.itemUnits.history(id), fixture.unit.id)
    await desktop.electron.evaluate(() => {
      const original = globalThis.fetch
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      const state = { original, release, received: false, captured: false, saves: [] as { body: string; status: number }[] }
      Reflect.set(globalThis, '__unit12ObservedRequests', state)
      globalThis.fetch = async (input, init) => {
        const url = new URL(String(input))
        const capture = url.pathname === '/v1/item-units' && url.search.includes('serialSearch=RETRY') && !state.captured
        if (capture) state.captured = true
        const response = await original(input, init)
        if (capture) { state.received = true; await held }
        if (url.pathname === '/v1/item-units/move' && init?.method === 'POST') state.saves.push({ body: String(init.body), status: response.status })
        return response
      }
    })
    await page.getByPlaceholder('Search by serial ID', { exact: true }).fill('RETRY')
    await expect.poll(() => desktop.electron.evaluate(() => Reflect.get(globalThis, '__unit12ObservedRequests').received)).toBe(true)
    await row.getByRole('button', { name: 'Transfer to…', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Transfer to…', exact: true })
    await form.getByRole('combobox').first().click()
    await page.getByRole('option', { name: 'Retry equipment B', exact: true }).click()
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await form.getByLabel('Event order', { exact: true }).fill('1')
    await form.getByLabel('Assigned by name', { exact: true }).fill('Returning equipment person')
    await desktop.database.db.exec(`CREATE SEQUENCE native_unit_fault_marker;
      CREATE FUNCTION fail_native_unit_move() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${fixture.unit.id} AND NEW.assigned_project_id = ${fixture.b.id} THEN
          IF NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE item_unit_id = NEW.id AND to_project_id = ${fixture.b.id}) THEN RAISE EXCEPTION 'unqualified native fault'; END IF;
          PERFORM nextval('native_unit_fault_marker'); RAISE EXCEPTION 'qualified native unit fault'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_native_unit_move BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION fail_native_unit_move()`)
    await form.getByRole('button', { name: 'Transfer', exact: true }).click()
    await expect(form.getByRole('alert'), 'failed movement must stay visibly unsuccessful').toContainText('Inventory service is unavailable')
    assert.equal((await desktop.database.db.queryOne('SELECT is_called FROM native_unit_fault_marker'))?.is_called, true)
    assert.deepEqual(await page.evaluate((id) => window.api.itemUnits.history(id), fixture.unit.id), before)
    await expect(form.getByLabel('Event date', { exact: true })).toHaveValue('2026-11-03')
    await expect(form.getByLabel('Assigned by name', { exact: true })).toHaveValue('Returning equipment person')
    await desktop.electron.evaluate(() => Reflect.get(globalThis, '__unit12ObservedRequests').release())
    await page.evaluate((id) => window.api.itemUnits.history(id), fixture.unit.id)
    await expect(form.getByRole('alert'), 'late list refresh must not erase failed movement error').toContainText('Inventory service is unavailable')
    await desktop.database.db.exec('DROP TRIGGER fail_native_unit_move ON item_units')
    await form.getByRole('button', { name: 'Transfer', exact: true }).click()
    await expect(form).not.toBeVisible()
    const requests = await desktop.electron.evaluate(() => Reflect.get(globalThis, '__unit12ObservedRequests').saves as { body: string; status: number }[])
    assert.deepEqual(requests.map((r) => r.status), [503, 200])
    assert.equal(requests[1].body, requests[0].body, 'native retained-form retry must send identical movement body bytes')
    const saved = await page.evaluate((id) => window.api.itemUnits.history(id), fixture.unit.id)
    assert.equal(saved.movements.length, 2)
    assert.equal(saved.unit.assignedProjectId, fixture.b.id)
  } catch (e) { throw desktop.redact(e) } finally {
    try { await desktop.electron.evaluate(() => { const state = Reflect.get(globalThis, '__unit12ObservedRequests'); if (state) { state.release(); globalThis.fetch = state.original; Reflect.deleteProperty(globalThis, '__unit12ObservedRequests') } }) }
    finally { await desktop.cleanup() }
  }
})

test('native pending correction disables reselection and completes without stranding its next form', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const unit = await desktop.page.evaluate(async () => {
      const a = await window.api.projects.create({ name: 'Pending correction A', location: null, updatedBy: null, lastUpdatedDate: null })
      const b = await window.api.projects.create({ name: 'Pending correction B', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Pending correction drill', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'PENDING-CORRECTION-12', assignedProjectId: a.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Original person' }, reason: '' } })
      await window.api.itemUnits.update(unit.id, { itemId: item.id, serialId: unit.serialId, assignedProjectId: b.id, status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: null,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 1, fromProjectId: a.id, eventDate: '2026-11-03', eventOrder: 1, assignedBy: { kind: 'name', name: 'Transfer person' }, reason: '' } })
      return unit
    })
    const page = desktop.page
    await page.getByRole('button', { name: 'Item units', exact: true }).click()
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'PENDING-CORRECTION-12', exact: true }) }).getByRole('button', { name: 'Project stays', exact: true }).click()
    const history = page.getByRole('region', { name: 'Unit project stays', exact: true })
    const selectors = history.getByRole('button', { name: 'Correct movement', exact: true })
    await expect(selectors).toHaveCount(2)
    await selectors.first().click()
    const form = page.getByRole('group', { name: 'Audited unit correction', exact: true })
    await form.getByLabel('Event date', { exact: true }).fill('2026-11-01')
    await form.getByLabel('Correction reason', { exact: true }).fill('Recovered arrival while response is pending')
    await desktop.electron.evaluate(() => {
      const original = globalThis.fetch
      let release!: () => void
      const held = new Promise<void>((resolve) => { release = resolve })
      const state = { original, release, received: false }
      Reflect.set(globalThis, '__unit12PendingCorrection', state)
      globalThis.fetch = async (input, init) => {
        const response = await original(input, init)
        if (new URL(String(input)).pathname.endsWith('/corrections') && init?.method === 'POST') { state.received = true; await held }
        return response
      }
    })
    await form.getByRole('button', { name: 'Save correction', exact: true }).click()
    await expect.poll(() => desktop.electron.evaluate(() => Reflect.get(globalThis, '__unit12PendingCorrection').received)).toBe(true)
    const committed = await page.evaluate((id) => window.api.itemUnits.history(id), unit.id)
    assert.equal(committed.revision, 3, 'real correction must commit before testing pending native controls')
    assert.equal(committed.corrections.length, 1)
    for (const selector of await selectors.all()) await expect(selector, 'pending correction must disable every correction selector').toBeDisabled()
    await desktop.electron.evaluate(() => Reflect.get(globalThis, '__unit12PendingCorrection').release())
    await expect(form).not.toBeVisible()
    await expect(history).toContainText('2026-11-01')
    await expect(history.getByRole('button', { name: 'Refresh unit history', exact: true })).toBeEnabled()
    await selectors.last().click()
    await expect(form.getByRole('button', { name: 'Cancel correction', exact: true }), 'a later correction form must remain usable').toBeEnabled()
    await form.getByRole('button', { name: 'Cancel correction', exact: true }).click()
    assert.equal((await page.evaluate((id) => window.api.itemUnits.history(id), unit.id)).corrections.length, 1)
  } catch (e) { throw desktop.redact(e) } finally {
    try { await desktop.electron.evaluate(() => { const state = Reflect.get(globalThis, '__unit12PendingCorrection'); if (state) { state.release(); globalThis.fetch = state.original; Reflect.deleteProperty(globalThis, '__unit12PendingCorrection') } }) }
    finally { await desktop.cleanup() }
  }
})
