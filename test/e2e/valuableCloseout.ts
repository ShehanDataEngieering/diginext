import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('native closeout preserves a valuable physical return with pending original evidence during Storage failure', { timeout: 180000 }, async () => {
  let failing = false, qualified = 0
  const d = await launchTestDesktop({ kitOwner: true, storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (failing && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'closeout fault must forward a real original gallery read')
      await response.arrayBuffer(); qualified++; throw new Error('Qualified lost closeout photo response')
    }
    return response
  } })
  try {
    await signInDesktop(d)
    const bytes = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
    const file = join(d.profile, 'original-closeout.png'); writeFileSync(file, Buffer.from(bytes, 'base64'))
    const setup = await d.page.evaluate(async (file) => {
      const p = await window.api.projects.create({ name: 'Pending closeout', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Tools', name: 'Pending kit', initialStock: 0 })
      const photo = await window.api.photos.import(file)
      const u = await window.api.itemUnits.create({ itemId: item.id, serialId: 'PENDING21', assignedProjectId: p.id, status: 'In Use', auditDate: null, remarks: 'Original facts', photoRefs: [photo.reference], photoEvidenceRef: photo.reference,
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Responsible' }, reason: '' } })
      await window.api.valuable.set(u.id, { valuable: true, expectedRevision: 1 })
      await window.api.valuable.checklist(u.id, { expectedVersion: 0, components: ['Motor'] })
      return { p, u, photo }
    }, file)
    failing = true
    const result = await d.page.evaluate(async ({ p, u }) => {
      try { return { saved: await window.api.handovers.create({ projectId: p.id, handoverDate: '2026-11-02', handedOverBy: 'Site', receivedBy: 'Stock', notes: 'Actual physical return', signatureRef: null,
        items: [{ itemUnitId: u.id, condition: 'Damaged', action: 'Return to stock', transferProjectId: null }], movement: { requestId: crypto.randomUUID(), eventDate: '2026-11-02', eventOrder: 1, assignedBy: { kind: 'name', name: 'Responsible' }, reason: '', sources: [{ unitId: u.id, expectedRevision: 1, fromProjectId: p.id }] } }), error: null } }
      catch (e) { return { saved: null, error: String(e) } }
    }, setup)
    assert.ok(qualified > 0, 'real closeout Storage fault must be qualified before the intended assertion')
    assert.ok(result.saved, 'native closeout must preserve the real valuable return despite unavailable originals')
    assert.equal(result.saved.evidence?.state, 'pending', 'unavailable originals must not masquerade as complete or legacy evidence')
    const state = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.equal(state.history.unit.assignedProjectId, null)
    assert.equal(state.holds.length, 1)
    failing = false
    await d.page.getByRole('button', { name: 'Handovers', exact: true }).click()
    await d.page.getByRole('button').filter({ hasText: 'Pending closeout' }).click()
    await expect(d.page.getByText('Physical return recorded · original evidence pending', { exact: true })).toBeVisible()
    const original = await d.page.evaluate((ref) => window.api.photos.read(ref), setup.photo.reference)
    assert.equal(original?.split(',')[1], bytes)
  } catch (e) { throw d.redact(e) } finally { failing = false; await d.cleanup() }
})
