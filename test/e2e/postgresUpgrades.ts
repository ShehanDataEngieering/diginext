import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { applySchema } from '../../src/main/db/schema'
import { createItem } from '../../src/main/db/repositories/items'
import { createProject } from '../../src/main/db/repositories/projects'
import { launchTestDesktop } from '../support/desktop'

test('native startup upgrades a released inventory and preserves it across a full app restart', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ prepareDatabase: async (db) => {
    await applySchema(db)
    await db.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [1, 'initial schema'])
    const item = await createItem(db, { category: 'Legacy', name: 'Harness', initialStock: 0 })
    const project = await createProject(db, { name: 'Existing Site', location: null, updatedBy: null, lastUpdatedDate: null })
    // Populate the released schema directly; today's repository requires migration 7.
    await db.query(`INSERT INTO item_units (item_id, serial_id, assigned_project_id, audit_date, remarks, status)
      VALUES (?, ?, ?, ?, ?, ?)`, [item.id, 'LEGACY-E2E-001', project.id, '2026-10-01', 'Recorded before upgrade', 'In Use'])
    await db.query(`INSERT INTO transfers (date, item_id, serial_id, qty, from_project_id, to_project_id, transferred_by, authorized_by, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ['2026-10-02', item.id, 'LEGACY-E2E-001', 1, null, project.id, 'Test lead', null, 'Existing movement', 'Completed'])
    await db.query('UPDATE items SET initial_stock = 1 WHERE id = ?', [item.id])
  } })
  try {
    const page = desktop.page
    await page.getByLabel('Email', { exact: true }).fill(desktop.email)
    await page.getByLabel('Password', { exact: true }).fill(desktop.password)
    await page.getByRole('button', { name: 'Sign In', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Item units/ }).click()
    await expect(page.getByRole('row').filter({ hasText: 'LEGACY-E2E-001' })).toContainText('Existing Site')
    const before = await page.evaluate(() => window.api.itemUnits.list())
    assert.equal(before[0].remarks, 'Recorded before upgrade')
    const transfers = await page.evaluate(() => window.api.transfers.list())
    assert.equal(transfers[0].serialId, 'LEGACY-E2E-001')
    assert.equal(transfers[0].date, '2026-10-02')
    const restartedPage = await desktop.restart()
    await expect(restartedPage.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30_000 })
    const after = await restartedPage.evaluate(() => window.api.itemUnits.list())
    assert.deepEqual(after, before)
    assert.deepEqual(await restartedPage.evaluate(() => window.api.transfers.list()), transfers)
    assert.deepEqual((await desktop.database.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((row) => row.version), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
