import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { delayProviderVerification, signInDesktop } from '../support/desktopAuthorization'

test('native unit serial search excludes nonmatching units', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Search harness', initialStock: 0 })
      const north = await window.api.projects.create({ name: 'North search site', location: null, updatedBy: null, lastUpdatedDate: null })
      const south = await window.api.projects.create({ name: 'South search site', location: null, updatedBy: null, lastUpdatedDate: null })
      for (const [serialId, assignedProjectId] of [['DG-ALPHA-001', north.id], ['DG-BETA-002', south.id], ['ID%_ONE', north.id], ['IDX_ONE', south.id]] as const) {
        await window.api.itemUnits.create({ ...({ itemId: item.id, serialId, assignedProjectId,
          auditDate: null, remarks: null, status: 'In Use', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      }
    })
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA-002', exact: true })).toBeVisible()
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill(' alpha ')
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA-001', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA-002', exact: true }), 'serial search must exclude a different unit').toHaveCount(0)
    await desktop.page.getByRole('combobox').filter({ hasText: 'All projects' }).click()
    await desktop.page.getByRole('option', { name: 'South search site', exact: true }).click()
    await expect(desktop.page.getByText('No units match these filters', { exact: true }), 'serial and project filters must intersect').toBeVisible()
    await expect(desktop.page.getByPlaceholder('Search by serial ID', { exact: true })).toHaveValue(' alpha ')
    await desktop.page.getByRole('combobox').filter({ hasText: 'South search site' }).click()
    await desktop.page.getByRole('option', { name: 'North search site', exact: true }).click()
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA-001', exact: true })).toBeVisible()
    await desktop.page.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(desktop.page.getByRole('dialog')).toBeVisible()
    await desktop.page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(desktop.page.getByPlaceholder('Search by serial ID', { exact: true })).toHaveValue(' alpha ')
    await expect(desktop.page.getByRole('combobox').filter({ hasText: 'North search site' })).toBeVisible()
    await desktop.page.getByRole('button', { name: 'Edit', exact: true }).click()
    await desktop.page.getByLabel('Remarks', { exact: true }).fill('Checked during search')
    await desktop.page.getByRole('button', { name: 'Save changes', exact: true }).click()
    await expect(desktop.page.getByRole('dialog')).not.toBeVisible()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'DG-ALPHA-001' })).toContainText('Checked during search')
    await expect(desktop.page.getByPlaceholder('Search by serial ID', { exact: true })).toHaveValue(' alpha ')
    await expect(desktop.page.getByRole('combobox').filter({ hasText: 'North search site' })).toBeVisible()
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('%_')
    await expect(desktop.page.getByRole('cell', { name: 'ID%_ONE', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA-001', exact: true }), 'wildcards are literal Serial/ID characters in human search').toHaveCount(0)
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('not-in-the-inventory')
    await expect(desktop.page.getByText('No units match these filters', { exact: true })).toBeVisible()
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('')
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA-001', exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA-002', exact: true })).toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native exact Serial/ID lookup distinguishes prefix case and punctuation variants', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Identified harness', initialStock: 0 })
      for (const serialId of ['DG-1', 'DG-10', 'dg-1', 'DG1', null]) {
        await window.api.itemUnits.create({ ...({ itemId: item.id, serialId, assignedProjectId: null,
          auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      }
    })
    const found = await desktop.page.evaluate(() => window.api.itemUnits.list({ serialId: 'DG-1' }))
    assert.deepEqual(found.map((unit) => unit.serialId), ['DG-1'], 'exact Serial/ID lookup must not return prefix case or punctuation variants')
    for (const [input, expected] of [[' DG-1 ', ['DG-1']], ['dg-1', ['dg-1']], ['DG1', ['DG1']], ['   ', []], ['UNKNOWN-ID', []]] as const) {
      const units = await desktop.page.evaluate((serialId) => window.api.itemUnits.list({ serialId }), input)
      assert.deepEqual(units.map((unit) => unit.serialId), expected, 'exact Serial/ID lookup must preserve identifier semantics including blank input')
    }
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native serial search shows pending work until its real response completes', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Pending search harness', initialStock: 0 })
      await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'DG-ALPHA', assignedProjectId: null,
        auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
    })
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA', exact: true })).toBeVisible()
    delayed = await delayProviderVerification(desktop)
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('alpha')
    await delayed.waitUntilReceived()
    await expect(desktop.page.getByText('Updating units…', { exact: true }), 'pending serial search must be visible to staff').toBeVisible()
    await delayed.release()
    await expect(desktop.page.getByText('Updating units…', { exact: true })).toHaveCount(0)
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA', exact: true })).toBeVisible()
  } catch (error) { throw desktop.redact(error) } finally {
    try { await delayed?.restore() } finally { await desktop.cleanup() }
  }
})

test('native serial search retains the latest results when an older response arrives last', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Overlapping search harness', initialStock: 0 })
      for (const serialId of ['DG-ALPHA', 'DG-BETA']) {
        await window.api.itemUnits.create({ ...({ itemId: item.id, serialId, assignedProjectId: null,
          auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      }
    })
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const table = desktop.page.getByRole('table', { name: 'Item units', exact: true })
    await expect(table).toHaveAttribute('aria-busy', 'false')
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA', exact: true })).toBeVisible()
    delayed = await delayProviderVerification(desktop, { firstOnly: true })
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('alpha')
    await delayed.waitUntilReceived()
    await desktop.page.getByPlaceholder('Search by serial ID', { exact: true }).fill('beta')
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA', exact: true })).toHaveCount(0)
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true })).toBeVisible()
    await delayed.release()
    await expect(table).toHaveAttribute('aria-busy', 'false')
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true }), 'later unit search must survive an earlier response arriving last').toBeVisible()
    await expect(desktop.page.getByRole('cell', { name: 'DG-ALPHA', exact: true })).toHaveCount(0)
    await expect(desktop.page.getByPlaceholder('Search by serial ID', { exact: true })).toHaveValue('beta')
  } catch (error) { throw desktop.redact(error) } finally {
    try { await delayed?.restore() } finally { await desktop.cleanup() }
  }
})

test('native transfer search combines partial serial visible fields and project history', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Safety', name: 'Tower harness', initialStock: 0 })
      const north = await window.api.projects.create({ name: 'North transfer site', location: null, updatedBy: null, lastUpdatedDate: null })
      const south = await window.api.projects.create({ name: 'South transfer site', location: null, updatedBy: null, lastUpdatedDate: null })
      const east = await window.api.projects.create({ name: 'East transfer site', location: null, updatedBy: null, lastUpdatedDate: null })
      const unitIds: number[] = []
      for (const serialId of ['DG-ALPHA', 'DG-BETA']) {
        const unit = await window.api.itemUnits.create({ ...({ itemId: item.id, serialId, assignedProjectId: null,
          auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
        unitIds.push(unit.id)
      }
      for (const [unitId, toProjectId, date, notes] of [
        [unitIds[0], north.id, '2026-11-01', 'Initial north delivery'],
        [unitIds[1], south.id, '2026-11-01', 'Initial south delivery'],
        [unitIds[0], east.id, '2026-11-02', 'Tower inspection'],
        [unitIds[0], south.id, '2026-11-03', 'Final delivery']
      ] as const) {
        await (async (fixtureInput: import('../../src/shared/ipc').MoveUnitsInput) => { const fixtureUnits = await window.api.itemUnits.list(); return window.api.itemUnits.move({ ...fixtureInput, movement: { requestId: crypto.randomUUID(), eventDate: fixtureInput.date, eventOrder: 1001, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: fixtureInput.unitIds.map((unitId) => { const unit = fixtureUnits.find((u) => u.id === unitId); return { unitId, expectedRevision: unit?.movementRevision ?? 0, fromProjectId: unit?.assignedProjectId ?? null } }) } }) })({ unitIds: [unitId], toProjectId, date,
          transferredBy: 'Search tester', authorizedBy: 'Search authorizer', notes })
      }
    })
    await desktop.page.getByRole('button', { name: 'Transfers', exact: true }).click()
    await expect(desktop.page.getByRole('heading', { name: 'Transfer Log', exact: true })).toBeVisible()
    const alpha = desktop.page.getByRole('row').filter({ hasText: 'DG-ALPHA' })
    const beta = desktop.page.getByRole('row').filter({ hasText: 'DG-BETA' })
    const search = desktop.page.getByRole('searchbox', { name: 'Search transfers', exact: true })
    await expect(alpha).toHaveCount(3)
    await expect(beta).toHaveCount(1)
    await search.fill(' alpha ')
    await expect(alpha).toHaveCount(3)
    await expect(beta, 'transfer search must exclude other serials').toHaveCount(0)
    await desktop.page.getByRole('combobox').click()
    await desktop.page.getByRole('option', { name: 'South transfer site', exact: true }).click()
    await expect(alpha, 'transfer search and project filter must intersect').toHaveCount(1)
    await expect(alpha).toContainText('East transfer site')
    await search.fill('north')
    await expect(desktop.page.getByText('No matching transfers', { exact: true })).toBeVisible()
    await desktop.page.getByRole('combobox').click()
    await desktop.page.getByRole('option', { name: 'All projects', exact: true }).click()
    await expect(alpha).toHaveCount(2)
    await alpha.filter({ hasText: '2026-11-02' }).click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Tower inspection' })).toContainText('Search tester')
    await expect(search).toHaveValue('north')
    await search.fill('INSPECT')
    await expect(alpha).toHaveCount(1)
    await desktop.page.getByRole('combobox').click()
    await desktop.page.getByRole('option', { name: 'East transfer site', exact: true }).click()
    await expect(alpha).toHaveCount(1)
    await alpha.click()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'Tower inspection' })).toHaveCount(0)
    await expect(search).toHaveValue('INSPECT')
    await search.fill('Search tester')
    await expect(alpha).toHaveCount(2)
    await search.fill('2026-11-03')
    await expect(alpha).toHaveCount(1)
    await search.fill('tower harness')
    await expect(alpha).toHaveCount(2)
    await search.fill('no-such-transfer')
    await expect(desktop.page.getByText('No matching transfers', { exact: true })).toBeVisible()
    await search.fill('')
    await expect(alpha).toHaveCount(2)
    await desktop.page.getByRole('combobox').click()
    await desktop.page.getByRole('option', { name: 'All projects', exact: true }).click()
    await expect(alpha).toHaveCount(3)
    await expect(beta).toHaveCount(1)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native search stays current when a pending delete finishes after the filter changes', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  let delayed: Awaited<ReturnType<typeof delayProviderVerification>> | undefined
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(async () => {
      const item = await window.api.items.create({ category: 'Test', name: 'Pending delete harness', initialStock: 0 })
      for (const serialId of ['DG-ALPHA', 'DG-BETA']) {
        await window.api.itemUnits.create({ ...({ itemId: item.id, serialId, assignedProjectId: null,
          auditDate: null, remarks: null, status: 'Available', photoEvidenceRef: null }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      }
    })
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const table = desktop.page.getByRole('table', { name: 'Item units', exact: true })
    const search = desktop.page.getByPlaceholder('Search by serial ID', { exact: true })
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true })).toBeVisible()
    await search.fill('alpha')
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true })).toHaveCount(0)
    delayed = await delayProviderVerification(desktop, { firstOnly: true })
    desktop.page.once('dialog', (dialog) => dialog.accept())
    await desktop.page.getByRole('button', { name: 'Delete', exact: true }).click()
    await delayed.waitUntilReceived()
    await search.fill('beta')
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true })).toBeVisible()
    await delayed.release()
    await expect(desktop.page.getByText('Unit deleted', { exact: true })).toBeVisible()
    await expect(table).toHaveAttribute('aria-busy', 'false')
    await expect(desktop.page.getByRole('cell', { name: 'DG-BETA', exact: true }), 'completed delete must reload the currently selected search').toBeVisible()
    await expect(search).toHaveValue('beta')
    assert.deepEqual(await desktop.page.evaluate(async () => (await window.api.itemUnits.list()).map((unit) => unit.serialId)), ['DG-BETA'], 'only the confirmed fixture unit was deleted')
  } catch (error) { throw desktop.redact(error) } finally {
    try { await delayed?.restore() } finally { await desktop.cleanup() }
  }
})
