import { fillMovementFixture } from '../support/movementFixtures'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native catalogue creation saves through the authenticated service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.getByRole('button', { name: 'Items', exact: true }).click()
    await desktop.page.getByRole('button', { name: 'Add item', exact: true }).first().click()
    const sheet = desktop.page.getByRole('dialog')
    await sheet.getByLabel('Category', { exact: true }).fill('Test')
    await sheet.getByLabel('Name', { exact: true }).fill('Service catalogue harness')
    await sheet.getByLabel('Initial stock', { exact: true }).fill('3')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet).not.toBeVisible()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Service catalogue harness' }), 'a catalogue write must persist its saved item').toContainText('3')
    const saved = await desktop.page.evaluate(() => window.api.items.list())
    assert.equal(saved.length, 1)
    assert.equal(saved[0].name, 'Service catalogue harness')
    assert.equal(saved[0].initialStock, 3)
    assert.ok(desktop.service.requests.some((request) => request.method === 'POST' && request.path === '/v1/items' && request.bearer),
      'catalogue creation must cross the authenticated service boundary')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native project save rejection recovers into a real unit assignment', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const unit = await desktop.page.evaluate(async () => {
      await window.api.projects.create({ name: 'Existing service project', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Test', name: 'Project assignment harness', initialStock: 0 })
      return window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'PROJECT-SERVICE-1', assignedProjectId: null,
        auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
    })
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    await desktop.page.getByRole('button', { name: 'Add project', exact: true }).first().click()
    const sheet = desktop.page.getByRole('dialog', { name: 'Add project', exact: true })
    await sheet.getByLabel('Name', { exact: true }).fill('Existing service project')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet, 'a rejected project save must keep its form open').toBeVisible()
    await expect(sheet.getByRole('alert'), 'a rejected project save must show actionable feedback in its form').toContainText('already exists')
    await expect(sheet.getByRole('alert')).not.toContainText('projects:create')
    assert.equal((await desktop.page.evaluate(() => window.api.projects.list())).length, 1)
    await sheet.getByLabel('Name', { exact: true }).fill('Recovered service project')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet).not.toBeVisible()
    const assign = desktop.page.getByRole('dialog', { name: 'Assign units to Recovered service project', exact: true })
    await expect(assign).toBeVisible()
    await assign.getByRole('row').filter({ hasText: 'PROJECT-SERVICE-1' }).getByRole('checkbox').check()
    await fillMovementFixture(assign)
    await assign.getByRole('button', { name: /^Assign/ }).click()
    await expect(assign, 'new-project assignment must save through the real service').not.toBeVisible()
    const projects = await desktop.page.evaluate(() => window.api.projects.list())
    const created = projects.find((project) => project.name === 'Recovered service project')
    const units = await desktop.page.evaluate(() => window.api.itemUnits.list())
    assert.equal(units.find((entry) => entry.id === unit.id)?.assignedProjectId, created?.id)
    assert.equal(units.find((entry) => entry.id === unit.id)?.status, 'In Use')
    const history = await desktop.page.evaluate(() => window.api.transfers.list())
    assert.equal(history.length, 1)
    assert.equal(history[0].serialId, 'PROJECT-SERVICE-1')
    assert.equal(history[0].toProjectId, created?.id)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native rejected catalogue saves stay in the form and recover with actionable feedback', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Existing service catalogue', initialStock: 0 }))
    await desktop.page.getByRole('button', { name: 'Items', exact: true }).click()
    await desktop.page.getByRole('button', { name: 'Add item', exact: true }).first().click()
    const sheet = desktop.page.getByRole('dialog')
    await sheet.getByLabel('Category', { exact: true }).fill('Test')
    await sheet.getByLabel('Name', { exact: true }).fill('Existing service catalogue')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet, 'a rejected catalogue save must keep its form open').toBeVisible()
    await expect(sheet.getByRole('alert'), 'a rejected catalogue save must show actionable feedback in its form').toContainText('already exists')
    await expect(sheet.getByRole('alert')).not.toContainText('items:create')
    await expect(desktop.page.getByText('Item type created', { exact: true })).toHaveCount(0)
    assert.equal((await desktop.page.evaluate(() => window.api.items.list())).length, 1,
      'a rejected catalogue save must not create an extra item')
    await sheet.getByLabel('Name', { exact: true }).fill('Recovered service catalogue')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet).not.toBeVisible()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Recovered service catalogue' })).toBeVisible()
    assert.equal((await desktop.page.evaluate(() => window.api.items.list())).length, 2)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native unit editing and quantity-only deletion use service operations and retain stock counts', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const { unit, manual } = await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Service unit harness', initialStock: 0 })
      await window.api.projects.create({ name: 'Unit service site', location: null, updatedBy: null, lastUpdatedDate: null })
      const input = { itemId: item.id, assignedProjectId: null, auditDate: null, remarks: null, status: 'Available' as const, photoEvidenceRef: null }
      const unit = await window.api.itemUnits.create({ ...({ ...input, serialId: 'SERVICE-UNIT-1' }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const manual = await window.api.itemUnits.create({ ...({ ...input, serialId: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      return { unit, manual }
    })
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await desktop.page.getByRole('row').filter({ hasText: 'SERVICE-UNIT-1' }).getByRole('button', { name: 'Edit', exact: true }).click()
    const sheet = desktop.page.getByRole('dialog')
    await sheet.getByLabel('Serial / unique ID').fill('SERVICE-UNIT-EDITED')
    await sheet.getByLabel('Remarks', { exact: true }).fill('Saved through service')
    await sheet.getByRole('combobox').nth(1).click()
    await desktop.page.getByRole('option', { name: 'Unit service site', exact: true }).click()
    if (await sheet.getByLabel('Event order', { exact: true }).isVisible()) await fillMovementFixture(sheet)
    await sheet.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expect(sheet, 'unit edit must return the saved state').not.toBeVisible()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'SERVICE-UNIT-EDITED' })).toContainText('Unit service site')
    const saved = await desktop.page.evaluate(() => window.api.itemUnits.list())
    const edited = saved.find((entry) => entry.id === unit.id)
    assert.equal(edited?.remarks, 'Saved through service', 'unit editing must update the selected physical unit')
    assert.equal(edited?.status, 'In Use')
    assert.equal(saved.find((entry) => entry.id === manual.id)?.serialId, null, 'quantity-only units must keep their manual identity')
    assert.equal((await desktop.page.evaluate(() => window.api.items.list()))[0].initialStock, 2)
    await desktop.page.evaluate(async (id) => {
      const current = (await window.api.itemUnits.list()).find((u) => u.id === id)!
      await window.api.itemUnits.move({ unitIds: [id], toProjectId: null, date: '2026-11-05', transferredBy: null, authorizedBy: null, notes: 'Return before removal',
        movement: { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 10000, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '',
          sources: [{ unitId: id, expectedRevision: current.movementRevision, fromProjectId: current.assignedProjectId }] } })
    }, unit.id)
    await desktop.page.evaluate((id) => window.api.itemUnits.delete(id), unit.id)
    assert.equal((await desktop.page.evaluate(() => window.api.items.list()))[0].initialStock, 1, 'unit deletion must update its item stock')
    await desktop.page.evaluate((id) => window.api.itemUnits.delete(id), manual.id)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.itemUnits.list()), [])
    assert.equal((await desktop.page.evaluate(() => window.api.items.list()))[0].initialStock, 0)
    for (const [method, path] of [['POST', '/v1/item-units'], ['GET', '/v1/item-units'], ['PUT', `/v1/item-units/${unit.id}`], ['DELETE', `/v1/item-units/${unit.id}`], ['DELETE', `/v1/item-units/${manual.id}`]]) {
      assert.ok(desktop.service.requests.some((request) => request.method === method && request.path === path && request.bearer),
        `unit ${method} must cross the authenticated service boundary`)
    }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native assignments returns and project closeout retain atomic service history and retirement rules', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const fixture = await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Assignment service harness', initialStock: 0 })
      const north = await window.api.projects.create({ name: 'North service site', location: null, updatedBy: null, lastUpdatedDate: null })
      const south = await window.api.projects.create({ name: 'South service site', location: null, updatedBy: null, lastUpdatedDate: null })
      const input = { itemId: item.id, assignedProjectId: null, auditDate: null, remarks: null, status: 'Available' as const, photoEvidenceRef: null }
      const active = await window.api.itemUnits.create({ ...({ ...input, serialId: 'ASSIGN-SERVICE-1' }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const manual = await window.api.itemUnits.create({ ...({ ...input, serialId: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      const retired = await window.api.itemUnits.create({ ...({ ...input, serialId: 'RETIRED-SERVICE-1', status: 'Retired-Damaged', assignedProjectId: north.id }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      return { north, south, active, manual, retired }
    })
    const input = { unitIds: [fixture.active.id, fixture.manual.id, fixture.retired.id], toProjectId: fixture.north.id,
      date: '2026-11-05', transferredBy: 'Synthetic lead', authorizedBy: 'Synthetic reviewer', notes: 'Initial service assignment' }
    const moved = await desktop.page.evaluate((details) => (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1001, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })(details), input)
    assert.deepEqual(moved, { movedCount: 2, skippedRetired: 1 }, 'assignment must move live and quantity-only units while skipping retired units')
    assert.equal((await desktop.page.evaluate(() => window.api.transfers.list())).length, 2, 'successful assignments must retain movement history')
    const failed = await desktop.page.evaluate(async (details) => {
      try { return { result: await (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1002, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })(details), error: null } }
      catch (error) { return { result: null, error: error instanceof Error ? error.message : String(error) } }
    }, { ...input, unitIds: [fixture.active.id, 2147483647], toProjectId: fixture.south.id })
    assert.equal(failed.result, null, 'a rejected batch must not report a successful assignment')
    assert.match(failed.error ?? '', /not found/)
    const afterFailure = await desktop.page.evaluate(() => window.api.itemUnits.list())
    assert.equal(afterFailure.find((unit) => unit.id === fixture.active.id)?.assignedProjectId, fixture.north.id,
      'failed assignment must roll back all unit and history changes')
    assert.equal((await desktop.page.evaluate(() => window.api.transfers.list())).length, 2,
      'failed assignment must roll back all unit and history changes')
    const returned = await desktop.page.evaluate((details) => (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1003, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })(details), { ...input, toProjectId: null, notes: 'Service return' })
    assert.deepEqual(returned, { movedCount: 2, skippedRetired: 1 })
    await desktop.page.evaluate((details) => (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1004, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })(details), { ...input, notes: 'Return before closeout' })
    await desktop.page.evaluate((id) => (async (id: number, status: import('../../src/shared/ipc').ProjectStatus) => { const units = await window.api.itemUnits.list({ projectId: id }); return window.api.projects.setStatus(id, status, status === 'completed' && units.length ? { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 1005, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: units.map((unit) => ({ unitId: unit.id, expectedRevision: unit.movementRevision, fromProjectId: unit.assignedProjectId })) } : undefined) })(id, 'completed'), fixture.north.id)
    const finalUnits = await desktop.page.evaluate(() => window.api.itemUnits.list())
    for (const id of [fixture.active.id, fixture.manual.id]) {
      const unit = finalUnits.find((entry) => entry.id === id)
      assert.equal(unit?.assignedProjectId, null, 'project closeout must release its live units')
      assert.equal(unit?.status, 'Available', 'returns and closeout must restore Available status')
    }
    const retired = finalUnits.find((unit) => unit.id === fixture.retired.id)
    assert.equal(retired?.status, 'Retired-Damaged', 'retired status must survive assignments and returns')
    assert.equal(retired?.assignedProjectId, null)
    assert.equal(retired?.retiredFromProjectId, fixture.north.id)
    const history = await desktop.page.evaluate(() => window.api.transfers.list())
    assert.equal(history.length, 8, 'each assignment return and closeout must retain movement history')
    const original = history.find((entry) => entry.serialId === 'ASSIGN-SERVICE-1' && entry.notes === 'Initial service assignment')
    assert.equal(original?.date, '2026-11-05')
    assert.equal(original?.transferredBy, 'Synthetic lead')
    assert.equal(original?.authorizedBy, 'Synthetic reviewer')
    assert.equal(history.some((entry) => entry.serialId === 'RETIRED-SERVICE-1'), false)
    assert.deepEqual(await desktop.page.evaluate((id) => window.api.transfers.byProject(id), fixture.south.id), [],
      'project history must exclude unrelated project movements')
    for (const [method, path] of [['POST', '/v1/item-units/move'], ['GET', '/v1/transfers'], ['GET', `/v1/transfers?projectId=${fixture.south.id}`]]) {
      assert.ok(desktop.service.requests.some((request) => request.method === method && request.path === path && request.bearer),
        `assignment history ${method} ${path} must cross the authenticated service boundary`)
    }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native project records and status changes persist through the service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const project = await desktop.page.evaluate(async () => {
      const created = await window.api.projects.create({ name: 'Service project', location: 'North', updatedBy: 'Synthetic lead', lastUpdatedDate: '2026-11-01' })
      const updated = await window.api.projects.update(created.id, { name: 'Edited service project', location: 'South', updatedBy: 'Synthetic reviewer', lastUpdatedDate: '2026-11-02' })
      if (updated.id !== created.id) throw new Error('Project edit changed its identity.')
      await (async (id: number, status: import('../../src/shared/ipc').ProjectStatus) => { const units = await window.api.itemUnits.list({ projectId: id }); return window.api.projects.setStatus(id, status, status === 'completed' && units.length ? { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 1006, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: units.map((unit) => ({ unitId: unit.id, expectedRevision: unit.movementRevision, fromProjectId: unit.assignedProjectId })) } : undefined) })(created.id, 'completed')
      return created
    })
    await desktop.page.reload()
    await expect(desktop.page.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30_000 })
    const projects = await desktop.page.evaluate(() => window.api.projects.list())
    assert.deepEqual(projects, [{ id: project.id, name: 'Edited service project', location: 'South', updatedBy: 'Synthetic reviewer', lastUpdatedDate: '2026-11-02', status: 'completed' }],
      'project details and completed status must survive reload')
    for (const [method, path] of [['POST', '/v1/projects'], ['PUT', `/v1/projects/${project.id}`], ['PATCH', `/v1/projects/${project.id}/status`], ['GET', '/v1/projects']]) {
      assert.ok(desktop.service.requests.some((request) => request.method === method && request.path === path && request.bearer),
        `project ${method} must cross the authenticated service boundary`)
    }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native catalogue edits, lists and deletes preserve saved service state across reload', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const item = await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Editable service harness', initialStock: 2 }))
    await desktop.page.getByRole('button', { name: 'Items', exact: true }).click()
    await desktop.page.getByRole('row').filter({ hasText: 'Editable service harness' }).getByRole('button', { name: 'Edit', exact: true }).click()
    const sheet = desktop.page.getByRole('dialog')
    await sheet.getByLabel('Name', { exact: true }).fill('Edited service harness')
    await sheet.getByLabel('Initial stock', { exact: true }).fill('4')
    if (await sheet.getByLabel('Event order', { exact: true }).isVisible()) await fillMovementFixture(sheet)
    await sheet.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expect(sheet, 'catalogue edit must finish with the saved item').not.toBeVisible()
    await desktop.page.reload()
    await expect(desktop.page.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30_000 })
    await desktop.page.getByRole('button', { name: 'Items', exact: true }).click()
    const row = desktop.page.getByRole('row').filter({ hasText: 'Edited service harness' })
    await expect(row, 'catalogue edit must survive a new renderer session').toContainText('4')
    desktop.page.once('dialog', (dialog) => dialog.accept())
    await row.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(desktop.page.getByText('No items yet', { exact: true })).toBeVisible()
    assert.deepEqual(await desktop.page.evaluate(() => window.api.items.list()), [])
    for (const [method, path] of [['PUT', `/v1/items/${item.id}`], ['GET', '/v1/items'], ['DELETE', `/v1/items/${item.id}`]]) {
      assert.ok(desktop.service.requests.some((request) => request.method === method && request.path === path && request.bearer),
        `catalogue ${method} must cross the authenticated service boundary`)
    }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
