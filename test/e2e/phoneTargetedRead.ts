import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { phoneFixture } from '../support/phone'

test('positive camera scans and current kit refresh read only the selected unit', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'PHONE-SECOND', assignedProjectId: null, status: 'Available', movement: undefined })
    await f.json(`/v1/valuable-units/${second.id}`, 'PUT', { valuable: true, expectedRevision: 0 })
    await f.json(`/v1/valuable-units/${second.id}/checklist`, 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    assert.equal((await f.json('/v1/valuable-units')).length, 2, 'two real units must exist before the camera observation')
    const fleetReads: string[] = [], targetedReads: string[] = []
    f.page.on('request', request => {
      if (request.method() !== 'GET') return
      const path = new URL(request.url()).pathname
      if (path === '/v1/valuable-units') fleetReads.push(path)
      if (/^\/v1\/valuable-units\/\d+$/.test(path)) targetedReads.push(path)
    })
    await f.signIn(f.page)
    await f.page.getByRole('combobox', { name: 'Destination project', exact: true }).selectOption(String(f.b.id))
    await f.scan(f.page)
    await expect(f.page.getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await expect(f.page.getByRole('button', { name: 'Save assignment', exact: true })).toBeEnabled()
    await f.scan(f.page, 'PHONE-SECOND')
    await expect(f.page.getByRole('heading', { name: 'PHONE-SECOND', exact: true })).toBeVisible()
    await expect(f.page.getByText('Current checklist version: 1', { exact: true })).toBeVisible()
    await f.json(`/v1/valuable-units/${second.id}/checklist`, 'POST', { expectedVersion: 1, components: ['Motor', 'Battery', 'Charger'] })
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Current kit refreshed.')
    await expect(f.page.getByText('Current checklist version: 2', { exact: true }), 'refresh must display the current targeted checklist').toBeVisible()
    assert.deepEqual(fleetReads, [], 'target-only camera scan and explicit kit refresh must not read the full fleet')
    assert.deepEqual(targetedReads, [`/v1/valuable-units/${f.unit.id}`, `/v1/valuable-units/${second.id}`, `/v1/valuable-units/${second.id}`], 'ordinary scan, valuable scan and refresh each read their exact target')
    assert.equal((await f.history()).movements.length, 1, 'scanning and refreshing do not move inventory')
  } catch (error) { throw f.redact(error) } finally { await f.cleanup() }
})

test('targeted refresh failures and real serial changes do not fall back to fleet state', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    await f.json(`/v1/valuable-units/${f.unit.id}`, 'PUT', { valuable: true, expectedRevision: 1 })
    await f.json(`/v1/valuable-units/${f.unit.id}/checklist`, 'POST', { expectedVersion: 0, components: ['Motor'] })
    await f.signIn(f.page)
    await f.page.getByRole('combobox', { name: 'Destination project', exact: true }).selectOption(String(f.b.id))
    await f.scan(f.page)
    await expect(f.page.getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    const fleetReads: string[] = []
    f.page.on('request', request => { if (new URL(request.url()).pathname === '/v1/valuable-units') fleetReads.push(request.method()) })
    await f.page.route(`**/v1/valuable-units/${f.unit.id}`, async route => {
      const response = await route.fetch()
      assert.equal(response.status(), 200, 'interrupt only an actual authenticated target read')
      await route.abort('failed')
    })
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status'), 'failed target refresh stays a failed read').toHaveText('Network interrupted. Read failed. Retry online.')
    await expect(f.page.getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    assert.deepEqual(fleetReads, [], 'failed target refresh cannot fall back to the fleet')
    await f.page.unroute(`**/v1/valuable-units/${f.unit.id}`)
    await f.json(f.path, 'PUT', { ...f.unitInput, movement: undefined, serialId: 'HTTP-125' })
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status'), 'target refresh must reject a genuinely renamed serial').toContainText('Unit identity changed.')
    await expect(f.page.getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    assert.deepEqual(fleetReads, [])
    await f.scan(f.page, 'HTTP-125')
    await expect(f.page.getByRole('heading', { name: 'HTTP-125', exact: true })).toBeVisible()
    assert.equal((await f.history()).movements.length, 1, 'read failure and rename recovery add no movements')
  } catch (error) { throw f.redact(error) } finally { await f.cleanup() }
})
