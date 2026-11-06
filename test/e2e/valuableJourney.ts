import { createTestAccount } from '../support/authAccount'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native valuable kit checklist and movement journey', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop({ kitOwner: true })
  let reviewer: Awaited<ReturnType<typeof createTestAccount>> | undefined
  try {
    reviewer = await createTestAccount(); d.protectSecret(reviewer.password)
    await signInDesktop(d)
    const setup = await d.page.evaluate(async () => {
      const p = await window.api.projects.create({ name: 'Valuable project A', location: null, updatedBy: null, lastUpdatedDate: null })
      const q = await window.api.projects.create({ name: 'Valuable project B', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Unchanged category', name: 'Valuable journey kit', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'KIT-JOURNEY', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null })
      return { p, q, unit }
    })
    await d.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await d.page.getByLabel('Unit', { exact: true }).selectOption(String(setup.unit.id))
    await d.page.getByRole('button', { name: 'Mark valuable', exact: true }).click()
    await expect(d.page.getByRole('button', { name: 'Save kit checklist', exact: true }), 'reviewer must have an actual checklist editor').toBeVisible({ timeout: 3000 })
    await d.page.getByLabel('Reviewer account', { exact: true }).selectOption(reviewer.id)
    await d.page.getByLabel('Designation reason', { exact: true }).fill('Native designated review duty')
    await d.page.getByRole('button', { name: 'Appoint reviewer', exact: true }).click()
    await expect.poll(() => d.page.evaluate(() => window.api.kitReviewers.get().then((c) => c.reviewers.length)), { timeout: 30000 }).toBe(1)
    await d.page.evaluate((id) => window.api.users.setDisabled('', id, true), reviewer.id)
    await d.page.getByRole('button', { name: /^Dashboard/ }).click()
    await d.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await d.page.getByLabel('Unit', { exact: true }).selectOption(String(setup.unit.id))
    await expect(d.page.getByRole('option', { name: `${reviewer.email} · Disabled`, exact: true }), 'Avishka can select an inactive designated reviewer for removal').toHaveCount(1)
    await d.page.getByLabel('Reviewer account', { exact: true }).selectOption(reviewer.id)
    await d.page.getByLabel('Designation reason', { exact: true }).fill('Native review duty completed')
    await d.page.getByRole('button', { name: 'Remove reviewer', exact: true }).click()
    await expect.poll(() => d.page.evaluate(() => window.api.kitReviewers.get().then((c) => c.reviewers.length)), { timeout: 30000 }).toBe(0)
    await d.page.getByLabel('Expected components', { exact: true }).fill('Motor\nBattery')
    await d.page.getByRole('button', { name: 'Save kit checklist', exact: true }).click()
    await expect(d.page.getByText('Current checklist version: 1', { exact: true })).toBeVisible()
    const original = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
    const image = join(d.profile, 'kit-overview.png'); writeFileSync(image, Buffer.from(original, 'base64'))
    async function enter(destination: number | null, date: string, battery = 'present'): Promise<void> {
      await d.page.getByLabel('Kit destination', { exact: true }).selectOption(destination === null ? '' : String(destination))
      await d.page.getByLabel('Event date', { exact: true }).fill(date)
      await d.page.getByLabel('Assigned by name', { exact: true }).fill('Actual responsible person')
      await d.page.locator('input[type=file]').setInputFiles(image)
      await expect(d.page.getByText('Drag more photos here, or browse, to add them. The first is the cover.', { exact: true })).toBeVisible()
      await d.page.getByRole('checkbox', { name: 'The first photo clearly shows the kit and included parts', exact: true }).check()
      await d.page.getByLabel('Component Motor', { exact: true }).selectOption('present')
      await d.page.getByLabel('Component Battery', { exact: true }).selectOption(battery)
      await d.page.getByRole('button', { name: 'Save kit movement', exact: true }).click()
    }
    await enter(setup.p.id, '2026-11-01')
    await expect.poll(() => d.page.evaluate(() => window.api.valuable.list().then((s) => s[0].history.revision)), { timeout: 30000 }).toBe(1)
    await expect(d.page.getByText('Valuable individual unit · Current project: Valuable project A', { exact: true })).toBeVisible()
    await enter(setup.q.id, '2026-11-03')
    await expect.poll(() => d.page.evaluate(() => window.api.valuable.list().then((s) => s[0].history.revision)), { timeout: 30000 }).toBe(2)
    await expect(d.page.getByText('2026-11-01 → 2026-11-03 · 2 Project Days', { exact: true })).toBeVisible()
    await enter(null, '2026-11-04', 'missing')
    await expect(d.page.getByText('Review Hold · reassignment blocked', { exact: true })).toBeVisible({ timeout: 30000 })
    const saved = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.equal(saved.checks.length, 3, 'native complete outgoing transfer and problematic return each retain one check')
    assert.equal(saved.history.unit.assignedProjectId, null)
    assert.equal(saved.holds.length, 1)
    assert.equal(d.service.requests.filter((r) => r.path.endsWith('/move') && r.method === 'POST').length, 3, 'native movements cross actual independent HTTP')
    assert.equal(d.service.requests.some((r) => r.privilegedHeader), false, 'main forwards no Auth admin or database secret')
    for (const c of saved.checks) {
      const data = await d.page.evaluate((ref) => window.api.photos.read(ref), c.photoRefs[0])
      assert.equal(data?.split(',')[1], original, 'completed native check retains actual original bytes')
    }
    await d.page.evaluate(async (unit) => {
      await window.api.itemUnits.update(unit.id, { itemId: unit.itemId, serialId: unit.serialId, assignedProjectId: null, status: 'Retired-Damaged', auditDate: null, remarks: 'Retired after return', photoRefs: [], photoEvidenceRef: null })
    }, saved.history.unit)
    await d.restart()
    await d.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await d.page.getByLabel('Unit', { exact: true }).selectOption(String(setup.unit.id))
    await expect(d.page.getByText('Review Hold · reassignment blocked', { exact: true })).toBeVisible()
    const afterRetirement = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.deepEqual(afterRetirement.checks, saved.checks, 'native retirement and gallery changes preserve all original kit checks')
    const denied = await d.page.evaluate(async (unit) => {
      await window.api.auth.clearSession()
      const actions = [() => window.api.valuable.list(), () => window.api.valuable.set(unit.id, { valuable: true, expectedRevision: unit.movementRevision }),
        () => window.api.valuable.checklist(unit.id, { expectedVersion: 1, components: ['Unauthorized'] }),
        () => window.api.valuable.move(unit.id, { movement: { requestId: crypto.randomUUID(), expectedRevision: unit.movementRevision, fromProjectId: null, eventDate: '2026-11-05', eventOrder: 1, assignedBy: { kind: 'name', name: 'Unauthorized' }, reason: '' }, toProjectId: null, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: null } }),
        () => window.api.kitReviewers.get(), () => window.api.kitReviewers.set({ requestId: crypto.randomUUID(), subject: '00000000-0000-0000-0000-000000000000', designated: true, reason: 'Unauthorized' })]
      return Promise.all(actions.map(async (action) => { try { await action(); return 'allowed' } catch (e) { return String(e) } }))
    }, saved.history.unit)
    for (const result of denied) assert.match(result, /Not authorized/, 'every valuable preload capability revokes with the protected main session')
  } catch (e) { throw d.redact(e) } finally { try { await d.cleanup() } finally { await reviewer?.cleanup() } }
})
