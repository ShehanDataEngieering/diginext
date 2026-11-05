import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'

test('signed-in native desktop saves an assigned unit and reloads it through real IPC', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  const { page } = desktop
  try {
    assert.equal(await desktop.electron.evaluate(({ app }) => app.getPath('userData')), desktop.profile)
    await expect.poll(() => desktop.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true)
    console.log('Native test window is visible with a private profile')
    await page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    await page.evaluate(async () => {
      await window.api.items.create({ category: 'Test', name: 'Harness', initialStock: 0 })
      await window.api.projects.create({ name: 'Synthetic Site', location: null, updatedBy: null, lastUpdatedDate: null })
    })
    await page.getByRole('button', { name: /^Item units/ }).click()
    await page.getByRole('button', { name: 'Add unit', exact: true }).first().click()
    const sheet = page.getByRole('dialog')
    await sheet.getByRole('combobox').nth(0).click()
    await page.getByRole('option', { name: 'Test — Harness', exact: true }).click()
    await sheet.getByLabel('Serial / unique ID').fill('E2E-001')
    await sheet.getByRole('combobox').nth(1).click()
    await page.getByRole('option', { name: 'Synthetic Site', exact: true }).click()
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet).not.toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'E2E-001' })).toContainText('Synthetic Site')
    const units = await page.evaluate(() => window.api.itemUnits.list())
    assert.equal(units.length, 1)
    assert.equal(units[0].serialId, 'E2E-001')
    assert.equal(units[0].projectName, 'Synthetic Site')
    assert.equal(units[0].status, 'In Use')
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    const rollup = await page.evaluate(() => window.api.dashboard.rollup())
    assert.equal(rollup.rows[0].totalUnits, 1)
    assert.equal(rollup.rows[0].available, 0)
    assert.equal(Object.values(rollup.rows[0].countsByProjectId)[0], 1)

    // A duplicate serial is a real persistence rejection, not a stubbed IPC failure.
    await page.getByRole('button', { name: /^Item units/ }).click()
    await page.getByRole('button', { name: 'Add unit', exact: true }).first().click()
    await sheet.getByRole('combobox').nth(0).click()
    await page.getByRole('option', { name: 'Test — Harness', exact: true }).click()
    await sheet.getByLabel('Serial / unique ID').fill('E2E-001')
    await sheet.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(sheet.getByRole('alert'), 'a rejected unit save must show actionable feedback in its form').toContainText('Serial/ID already exists')
    await expect(sheet.getByRole('alert')).not.toContainText('item-units:create')
    await expect(sheet).toBeVisible()
    await expect(page.getByText('Unit added', { exact: true })).toHaveCount(0)
    const afterRejection = await page.evaluate(() => window.api.itemUnits.list())
    assert.equal(afterRejection.length, 1)
    assert.equal(afterRejection[0].projectName, 'Synthetic Site')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
