import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

test('a fresh submitted return overview retains ownership through transient read failure and later gallery removal', { timeout: 120000 }, async () => {
  let failing = false, qualified = 0
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (failing && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'failed return read must have received the actual fresh original object')
      await response.arrayBuffer(); qualified++; throw new Error('Qualified lost return overview response')
    }
    return response
  } })
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer-approved outgoing without overview' } })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    failing = true
    const returned = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null } })
    assert.ok(qualified > 0)
    assert.equal(returned.checks.at(-1)?.complete, false, 'unavailable originals must remain explicitly incomplete')
    failing = false
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Retired-Damaged', auditDate: null, remarks: 'Retired with pending evidence', photoRefs: [], photoEvidenceRef: null })
    assert.equal((await r.request(`/v1/photos/${photo.reference}`, 'DELETE')).status, 409, 'transient unavailable return originals must remain owned indefinitely')
    assert.equal((await r.save<string>(`/v1/photos/${photo.reference}`, 'GET')).split(',')[1], png, 'restored read returns the actual original submitted bytes')
  } finally { failing = false; await r.cleanup() }
})

test('retained completed checks remain publicly discoverable after valuable designation and inventory removal', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const check = { checklistVersion: 1, photoRefs: [photo.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null }
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    const returned = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check })
    assert.equal(returned.holds.length, 0, 'good complete return qualifies a removable valuable designation')
    await r.save(root, 'PUT', { valuable: false, expectedRevision: 2 })
    await r.save(`/v1/item-units/${r.unit.id}`, 'DELETE')
    const historical = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)
    assert.ok(historical, 'completed kit checks must remain discoverable after unmarking and removal')
    assert.deepEqual(historical.checks, returned.checks)
    assert.equal(historical.history.unit.removedFromInventory, true)
  } finally { await r.cleanup() }
})

test('ordinary closeout still refuses real Storage failure and missing originals then retries the same input after byte restoration', { timeout: 120000 }, async () => {
  let failing = false, qualified = 0
  const r = await valuableFixture({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (failing && (!init?.method || init.method === 'GET') && new URL(String(input)).pathname.includes('/storage/v1/object/')) {
      assert.equal(response.status, 200, 'ordinary failure forwards the real owned original read')
      await response.arrayBuffer(); qualified++; throw new Error('Qualified lost ordinary original response')
    }
    return response
  } })
  try {
    const photo = await r.save<{ reference: string }>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    const unit = await r.save<{ id: number }>('/v1/item-units', 'POST', { itemId: r.item.id, serialId: 'ORDINARY-ORIGINAL', assignedProjectId: r.p.id, status: 'In Use', auditDate: null, remarks: 'Original ordinary facts', photoRefs: [photo.reference], photoEvidenceRef: photo.reference, movement: r.movement() })
    const event = r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' })
    const input = { projectId: r.p.id, handoverDate: event.eventDate, handedOverBy: 'Site', receivedBy: 'Stock', notes: 'Ordinary return', signatureRef: null,
      items: [{ itemUnitId: unit.id, condition: 'Good', action: 'Return to stock', transferProjectId: null }], movement: { ...event, sources: [{ unitId: unit.id, expectedRevision: 1, fromProjectId: r.p.id }] } }
    failing = true
    const failed = await r.request('/v1/handovers', 'POST', input)
    assert.ok(qualified > 0, 'real ordinary Storage failure must be qualified before its public assertion')
    assert.equal(failed.status, 503, 'ordinary completion must still refuse an actual failed original read')
    failing = false
    const { removeTestPhoto } = await import('../support/photo')
    await removeTestPhoto(photo.reference)
    assert.equal(await r.save(`/v1/photos/${photo.reference}`, 'GET'), null, 'the real owned object must be absent before the missing-byte assertion')
    assert.equal((await r.request('/v1/handovers', 'POST', input)).status, 409, 'ordinary completion must refuse a real missing original')
    const { loadTestEnvironment } = await import('../support/environment')
    const { createClient } = await import('@supabase/supabase-js')
    const values = loadTestEnvironment()
    const client = createClient(values.SUPABASE_URL, values.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    const restored = await client.storage.from('photos').upload(photo.reference, Buffer.from(png, 'base64'), { contentType: 'image/png', upsert: false })
    assert.equal(restored.error, null, 'restore the exact owned original bytes through real private Storage')
    assert.equal((await r.save<string>(`/v1/photos/${photo.reference}`, 'GET')).split(',')[1], png)
    const response = await r.request('/v1/handovers', 'POST', input)
    assert.equal(response.status, 201, 'ordinary completion remains retryable with the identical input after original recovery')
    assert.equal((await response.json()).evidence.state, 'captured')
  } finally { failing = false; await r.cleanup() }
})
