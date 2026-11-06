import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('valuable unit capability after real signed-in unit and project setup', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const setup = await desktop.page.evaluate(async () => {
      const project = await window.api.projects.create({ name: 'Kit project', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Existing category', name: 'Existing kit type', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'KIT-21', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null })
      return { project, unit }
    })
    assert.ok(setup.project.id > 0 && setup.unit.id > 0, 'real public setup must succeed before the intended RED')
    await expect(desktop.page.getByRole('button', { name: 'Valuable units', exact: true }), 'signed-in staff must have a valuable-unit view').toBeVisible({ timeout: 3000 })
    await desktop.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await desktop.page.getByLabel('Unit', { exact: true }).selectOption(String(setup.unit.id))
    await desktop.page.getByRole('button', { name: 'Mark valuable', exact: true }).click()
    await expect(desktop.page.getByText('Valuable individual unit', { exact: false })).toBeVisible()
    const state = await desktop.page.evaluate(() => window.api.valuable.list())
    assert.equal(state.find((u) => u.history.unit.id === setup.unit.id)?.valuable, true, 'valuable designation persists on the individual unit')
    assert.equal(state[0].history.unit.itemCategory, 'Existing category', 'valuable designation preserves Item categories')
    await desktop.page.reload()
    await desktop.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await desktop.page.getByLabel('Unit', { exact: true }).selectOption(String(setup.unit.id))
    await expect(desktop.page.getByText('Valuable individual unit', { exact: false })).toBeVisible()
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
