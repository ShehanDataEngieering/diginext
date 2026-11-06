import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { phoneFixture } from '../support/phone'
import type { ValuableUnit } from '../../src/shared/ipc'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
test('targeted phone refresh reflects explicit reviewed release and preserves original missing facts through a fresh checked assignment', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const root = `/v1/valuable-units/${f.unit.id}`
    await f.json(root, 'PUT', { valuable: true, expectedRevision: 1 })
    await f.json(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const fleetReads: string[] = [], targets: string[] = []
    f.page.on('request', request => {
      const path = new URL(request.url()).pathname
      if (request.method() === 'GET' && path === '/v1/valuable-units') fleetReads.push(path)
      if (request.method() === 'GET' && path === root) targets.push(path)
    })
    await f.signIn(f.page)
    await f.page.getByRole('combobox', { name: 'Destination project', exact: true }).selectOption(String(f.b.id))
    await f.scan(f.page)
    const evidence = async (date: string, status: 'present' | 'missing') => {
      await f.page.getByLabel('Event date', { exact: true }).fill(date)
      await f.page.getByLabel('Event order', { exact: true }).fill('1')
      await f.page.getByLabel('Assigned by name', { exact: true }).fill('Phone responsible person')
      await f.page.getByLabel('Kit overview and optional extra photos', { exact: true }).setInputFiles({ name: 'overview.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
      await f.page.getByLabel('The first photo clearly shows the kit and included parts', { exact: true }).check()
      await f.page.getByLabel('Component Motor', { exact: true }).selectOption('present')
      await f.page.getByLabel('Component Battery', { exact: true }).selectOption(status)
    }
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await evidence('2026-11-05', 'missing')
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status')).toHaveText('Physical return saved with Review Hold. Reassignment blocked.', { timeout: 15000 })
    const held = await f.json(root) as ValuableUnit
    assert.equal(held.holds.length, 1)
    await f.json(root + '/corrections', 'POST', { requestId: randomUUID(), checkRequestId: held.holds[0].requestId, expectedVersion: 0, reason: 'Separate case inspected', condition: 'Battery found separately', answers: [{ component: 'Battery', status: 'present' }], photoRefs: [] })
    await f.json(root + '/release', 'POST', { requestId: randomUUID(), holdId: held.holds[0].id, expectedRevision: 2, expectedCorrectionVersion: 1, decision: 'as-is', reason: 'Explicit limited duty accepted', condition: 'Original missing Battery remains recorded' })
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Current kit refreshed.')
    await expect(f.page.getByText(/Review Hold · reassignment blocked:/)).toHaveCount(0)
    const history = f.page.getByRole('region', { name: 'Original kit checks', exact: true })
    await history.locator('summary').first().click()
    await expect(history.locator('details').first(), 'released phone kit retains the original missing component').toContainText('Battery: missing')
    const reviewed = await f.json(root) as ValuableUnit
    assert.deepEqual(reviewed.checks, held.checks)
    assert.equal(reviewed.corrections.length, 1)
    assert.equal(reviewed.releases.length, 1)
    await evidence('2026-11-06', 'present')
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'reviewed phone kit still requires a real fresh checked assignment').toHaveText('Kit movement and evidence saved. Ready for next scan.', { timeout: 15000 })
    const assigned = await f.json(root) as ValuableUnit
    assert.equal(assigned.history.unit.assignedProjectId, f.b.id)
    assert.equal(assigned.checks.length, 2)
    assert.deepEqual(assigned.checks[0], held.checks[0])
    assert.deepEqual(assigned.releases, reviewed.releases)
    assert.deepEqual(assigned.corrections, reviewed.corrections)
    for (const ref of held.checks[0].photoRefs) assert.equal(await f.json(`/v1/photos/${ref}`), `data:image/png;base64,${png}`)
    assert.deepEqual(fleetReads, [], 'phone hold release refresh and reassignment never fall back to full fleet reads')
    assert.deepEqual(targets, [root, root], 'scan and post-review refresh each read the exact current target')
  } catch (error) { throw f.redact(error) } finally { await f.cleanup() }
})
