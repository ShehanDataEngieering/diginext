import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'playwright/test'
import ExcelJS from 'exceljs'
import type { PhotoImportResult } from '../../src/shared/ipc'
import { HANDOVER_ACTIONS } from '../../src/shared/ipc'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

// Two actual RGBA pixels, with valid PNG chunks and checksums.
const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
const portraitPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAADklEQVR4nGNg+A+CQAQAFfQE/MAaDaIAAAAASUVORK5CYII='

test('native photo upload gallery and view use authenticated service operations', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'service-gallery.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    await desktop.page.evaluate(async (reference) => {
      const item = await window.api.items.create({ category: 'Test', name: 'Photo service kit', initialStock: 0 })
      await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'SERVICE-PHOTO-1', assignedProjectId: null,
        status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: reference, photoRefs: [reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
    }, imported.reference)
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const row = desktop.page.getByRole('row').filter({ hasText: 'SERVICE-PHOTO-1' })
    const thumbnail = row.getByRole('img', { name: 'SERVICE-PHOTO-1', exact: true })
    await expect(thumbnail).toBeVisible()
    await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth),
      { message: 'the native gallery thumbnail must decode the original photo' }).toBe(2)
    await row.getByTitle('View photo — SERVICE-PHOTO-1', { exact: true }).click()
    const viewer = desktop.page.getByRole('dialog')
    await expect(viewer.getByRole('img', { name: 'SERVICE-PHOTO-1', exact: true })).toBeVisible()
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference),
      `data:image/png;base64,${pngBase64}`, 'photo reads must preserve the original uploaded bytes')
    assert.ok(desktop.service.requests.some((request) => request.method === 'POST' && request.path === '/v1/photos' && request.bearer),
      'native photo uploads must cross the authenticated service boundary')
    assert.ok(desktop.service.requests.some((request) => request.method === 'GET' && request.path === `/v1/photos/${imported.reference}` && request.bearer),
      'native photo reads must cross the authenticated service boundary')
    assert.equal(desktop.service.requests.some((request) => request.privilegedHeader), false, 'photo requests must not send privileged configuration')
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native photo upload rejects disguised non-image content without reporting success', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'disguised.png')
    writeFileSync(path, '<html>This is not an image.</html>')
    const imported = await desktop.page.evaluate(async (source) => {
      try { return { result: await window.api.photos.import(source), error: null } }
      catch (error) { return { result: null, error: error instanceof Error ? error.message : String(error) } }
    }, path)
    assert.equal(imported.result, null, 'unsupported image content must not be reported as a successful upload')
    assert.match(imported.error ?? '', /Unsupported image content/i, 'unsupported content must explain why a different image is needed')
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native photo-log project tagging and removal use authenticated service operations', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'photo-log-service.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const { entry, second } = await desktop.page.evaluate(async (reference) => {
      const first = await window.api.projects.create({ name: 'Photo service north', location: null, updatedBy: null, lastUpdatedDate: null })
      const second = await window.api.projects.create({ name: 'Photo service south', location: null, updatedBy: null, lastUpdatedDate: null })
      const entry = await window.api.photoLog.create({ label: 'Service toolbox overview', photoEvidenceRef: reference, projectId: first.id })
      await window.api.photoLog.setProject(entry.id, second.id)
      return { entry, second }
    }, imported.reference)
    const saved = await desktop.page.evaluate(() => window.api.photoLog.list())
    assert.equal(saved.length, 1)
    assert.equal(saved[0].label, 'Service toolbox overview')
    assert.equal(saved[0].projectId, second.id, 'photo-log tagging must return the saved project')
    assert.equal(saved[0].projectName, 'Photo service south')
    const untagged = await desktop.page.evaluate((id) => window.api.photoLog.setProject(id, null), entry.id)
    assert.equal(untagged.projectId, null)
    assert.equal(untagged.projectName, null)
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference), `data:image/png;base64,${pngBase64}`)
    await desktop.page.evaluate((id) => window.api.photoLog.delete(id), entry.id)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.photoLog.list()), [])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference), null,
      'deleting an unreferenced photo-log entry must remove its private object')
    for (const [method, path] of [['POST', '/v1/photo-log'], ['GET', '/v1/photo-log'], ['PATCH', `/v1/photo-log/${entry.id}/project`], ['DELETE', `/v1/photo-log/${entry.id}`]]) {
      assert.ok(desktop.service.requests.some((request) => request.method === method && request.path === path && request.bearer),
        `photo log ${method} must cross the authenticated service boundary`)
    }
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native photo-log removal preserves a photo still used by a unit gallery', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'shared-gallery-photo.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const entry = await desktop.page.evaluate(async (reference) => {
      const item = await window.api.items.create({ category: 'Test', name: 'Shared photo kit', initialStock: 0 })
      await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'SHARED-PHOTO-1', assignedProjectId: null,
        status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: reference, photoRefs: [reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      return window.api.photoLog.create({ label: 'Shared overview', photoEvidenceRef: reference, projectId: null })
    }, imported.reference)
    await desktop.page.evaluate((id) => window.api.photoLog.delete(id), entry.id)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.photoLog.list()), [])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference), `data:image/png;base64,${pngBase64}`,
      'photo-log deletion must preserve an object still required by a current unit gallery')
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const image = desktop.page.getByRole('row').filter({ hasText: 'SHARED-PHOTO-1' }).getByRole('img', { name: 'SHARED-PHOTO-1', exact: true })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native gallery edits and unit deletion clean their objects through the service', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  const photos: PhotoImportResult[] = []
  try {
    await signInDesktop(desktop)
    for (const name of ['first-gallery.png', 'second-gallery.png']) {
      const path = join(desktop.profile, name)
      writeFileSync(path, Buffer.from(pngBase64, 'base64'))
      const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
      photos.push(imported)
    }
    const unit = await desktop.page.evaluate(async (refs) => {
      const item = await window.api.items.create({ category: 'Test', name: 'Service gallery cleanup', initialStock: 0 })
      return window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'GALLERY-CLEANUP-1', assignedProjectId: null,
        status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: refs[0], photoRefs: refs }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
    }, photos.map((photo) => photo.reference))
    const edited = await desktop.page.evaluate(({ unit, reference }) => window.api.itemUnits.update(unit.id, {
      itemId: unit.itemId, serialId: unit.serialId, assignedProjectId: unit.assignedProjectId, status: unit.status,
      auditDate: unit.auditDate, remarks: unit.remarks, photoEvidenceRef: reference, photoRefs: [reference]
    }), { unit, reference: photos[1].reference })
    assert.deepEqual(edited.photoRefs, [photos[1].reference])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), photos[0].reference), null,
      'removing a gallery photo must clean its unreferenced object')
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), photos[1].reference), `data:image/png;base64,${pngBase64}`)
    await desktop.page.evaluate((id) => window.api.itemUnits.delete(id), unit.id)
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), photos[1].reference), null,
      'unit deletion must clean its remaining unreferenced gallery object')
    for (const photo of photos) {
      assert.ok(desktop.service.requests.some((request) => request.method === 'DELETE' && request.path === `/v1/photos/${photo.reference}` && request.bearer),
        'unit gallery cleanup must cross the authenticated service boundary')
    }
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native workbook exports read photos through the service without client Storage access', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'export-service-photo.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const project = await desktop.page.evaluate(async (reference) => {
      const project = await window.api.projects.create({ name: 'Photo export service site', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Test', name: 'Exported photo kit', initialStock: 0 })
      await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'EXPORT-PHOTO-1', assignedProjectId: project.id,
        status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: reference, photoRefs: [reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      return project
    }, imported.reference)
    // Control only main's external Storage transport. The real service and its
    // provider requests remain unchanged, as do the workbook application actions.
    await desktop.electron.evaluate(() => {
      const original = globalThis.fetch
      Reflect.set(globalThis, '__diginextDirectStorageAttempts', 0)
      globalThis.fetch = async (input, init) => {
        if (String(input).includes('/storage/v1/')) {
          Reflect.set(globalThis, '__diginextDirectStorageAttempts', Reflect.get(globalThis, '__diginextDirectStorageAttempts') + 1)
          throw new Error('Test transport prohibited direct client Storage access.')
        }
        return original(input, init)
      }
    })
    const exported = await desktop.page.evaluate((id) => window.api.excel.exportProject(id), project.id)
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.readFile(exported.filePath)
    assert.equal(workbook.worksheets.reduce((count, sheet) => count + sheet.getImages().length, 0), 2,
      'workbook photo reads must use the authenticated service instead of direct client Storage')
    assert.equal(await desktop.electron.evaluate(() => Reflect.get(globalThis, '__diginextDirectStorageAttempts')), 0)
    assert.ok(workbook.model.media.some((media) => media.buffer && Buffer.from(media.buffer).equals(Buffer.from(pngBase64, 'base64'))),
      'workbook exports must preserve the original private photo bytes')
    assert.ok(desktop.service.requests.some((request) => request.method === 'POST' && request.path === `/v1/workbooks/projects/${project.id}` && request.bearer))
  } catch (error) { throw desktop.redact(error) } finally {
    await desktop.cleanup()
  }
})

test('native gallery upload failure stays visible and adds no successful photo', { timeout: 180_000 }, async () => {
  let writeAttempted = false
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    if (init?.method === 'POST' && String(input).includes('/storage/v1/object/photos/')) {
      writeAttempted = true
      return new Response(JSON.stringify({ error: 'Controlled private Storage diagnostic' }), { status: 503 })
    }
    return fetch(input, init)
  } })
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Failed upload kit', initialStock: 0 }))
    const path = join(desktop.profile, 'failed-gallery.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await desktop.page.getByRole('button', { name: 'Add unit', exact: true }).click()
    const form = desktop.page.getByRole('dialog')
    await form.locator('input[type="file"]').setInputFiles(path)
    await expect.poll(() => writeAttempted, { message: 'the native file input must reach the real service Storage upload' }).toBe(true)
    await expect(form.getByRole('alert'), 'failed photo uploads must show an actionable error without adding a gallery photo')
      .toContainText('Inventory service is unavailable')
    await expect(form.getByRole('alert')).not.toContainText('photos:import')
    await expect(form.getByRole('alert')).not.toContainText('Controlled private Storage diagnostic')
    await expect(form.getByTitle('Remove photo', { exact: true })).toHaveCount(0)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native photo read failures stay visible and retry the original private object', { timeout: 180_000 }, async () => {
  let failReads = false
  let readAttempted = false
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    if (failReads && (init?.method ?? 'GET') === 'GET' && String(input).includes('/storage/v1/object/photos/')) {
      readAttempted = true
      return new Response(JSON.stringify({ error: 'Controlled private read diagnostic' }), { status: 503 })
    }
    return fetch(input, init)
  } })
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'retried-photo.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    await desktop.page.evaluate(async (reference) => {
      const item = await window.api.items.create({ category: 'Test', name: 'Retried photo kit', initialStock: 0 })
      await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'RETRY-PHOTO-1', assignedProjectId: null,
        status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: reference, photoRefs: [reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
    }, imported.reference)
    failReads = true
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const row = desktop.page.getByRole('row').filter({ hasText: 'RETRY-PHOTO-1' })
    await expect.poll(() => readAttempted).toBe(true)
    await expect(row.getByRole('alert'), 'failed photo reads must show an error instead of a missing-image success')
      .toContainText('Inventory service is unavailable')
    await expect(row.getByRole('alert')).not.toContainText('photos:read')
    await expect(row.getByRole('alert')).not.toContainText('Controlled private read diagnostic')
    failReads = false
    await row.getByRole('button', { name: 'Retry photo', exact: true }).click()
    await expect(row.getByRole('alert'), 'successful photo retry must clear the previous error').toHaveCount(0)
    const image = row.getByRole('img', { name: 'RETRY-PHOTO-1', exact: true })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference), `data:image/png;base64,${pngBase64}`)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native Browse uploads preserve chosen cover and gallery order after saving and reopening', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    await desktop.page.evaluate(() => window.api.items.create({ category: 'Test', name: 'Browse gallery kit', initialStock: 0 }))
    const first = join(desktop.profile, 'landscape.png')
    const second = join(desktop.profile, 'portrait.png')
    writeFileSync(first, Buffer.from(pngBase64, 'base64'))
    writeFileSync(second, Buffer.from(portraitPngBase64, 'base64'))
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    await desktop.page.getByRole('button', { name: 'Add unit', exact: true }).click()
    const form = desktop.page.getByRole('dialog')
    await form.getByRole('combobox').nth(0).click()
    await desktop.page.getByRole('option', { name: 'Test — Browse gallery kit', exact: true }).click()
    await form.getByLabel('Serial / unique ID').fill('BROWSE-GALLERY-1')
    await form.locator('input[type="file"]').setInputFiles([first, second])
    await expect(form.getByTitle('Remove photo', { exact: true })).toHaveCount(2)
    await expect.poll(() => form.locator('img').first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(2)
    await form.locator('img').nth(1).hover()
    await form.getByTitle('Make cover photo', { exact: true }).click()
    await expect.poll(() => form.locator('img').first().evaluate((image: HTMLImageElement) => image.naturalWidth),
      { message: 'choosing the cover must reorder the actual uploaded gallery' }).toBe(1)
    await form.getByRole('button', { name: 'Create', exact: true }).click()
    await expect(form).not.toBeVisible()
    await desktop.page.reload()
    await expect(desktop.page.getByRole('heading', { name: 'Main inventory', exact: true })).toBeVisible({ timeout: 30_000 })
    const units = await desktop.page.evaluate(() => window.api.itemUnits.list({ serialId: 'BROWSE-GALLERY-1' }))
    assert.equal(units.length, 1)
    assert.equal(units[0].photoRefs.length, 2)
    assert.equal(units[0].photoEvidenceRef, units[0].photoRefs[0])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), units[0].photoEvidenceRef!),
      `data:image/png;base64,${portraitPngBase64}`, 'the chosen gallery cover must survive save and a new renderer session')
    await desktop.page.getByRole('button', { name: /^Item units/ }).click()
    const row = desktop.page.getByRole('row').filter({ hasText: 'BROWSE-GALLERY-1' })
    await row.getByTitle('View 2 photos — BROWSE-GALLERY-1', { exact: true }).click()
    const viewer = desktop.page.getByRole('dialog')
    const image = viewer.getByRole('img', { name: 'BROWSE-GALLERY-1', exact: true })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(1)
    await viewer.getByTitle('Next', { exact: true }).click()
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      { message: 'reopened galleries must retain the other original uploaded photo' }).toBe(2)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native photo uploads refuse Storage reported as a public bucket', { timeout: 180_000 }, async () => {
  let privacyChecked = false
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (String(input).includes('/storage/v1/bucket/photos') && response.ok) {
      privacyChecked = true
      return new Response(JSON.stringify({ ...await response.json(), public: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      })
    }
    return response
  } })
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'private-required.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const result = await desktop.page.evaluate(async (source) => {
      try { return { photo: await window.api.photos.import(source), error: null } }
      catch (error) { return { photo: null, error: error instanceof Error ? error.message : String(error) } }
    }, path)
    assert.equal(privacyChecked, true)
    assert.equal(result.photo, null, 'photo uploads must refuse a bucket reported as public')
    assert.match(result.error ?? '', /Inventory service is unavailable/)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native photo-log cards explain read failures and retry their original image', { timeout: 180_000 }, async () => {
  let failReads = false
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    if (failReads && (init?.method ?? 'GET') === 'GET' && String(input).includes('/storage/v1/object/photos/')) {
      return new Response(JSON.stringify({ error: 'Controlled private card diagnostic' }), { status: 503 })
    }
    return fetch(input, init)
  } })
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'retry-log-card.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    await desktop.page.evaluate((reference) => window.api.photoLog.create({
      label: 'Retried toolbox overview', photoEvidenceRef: reference, projectId: null
    }), imported.reference)
    failReads = true
    await desktop.page.getByRole('button', { name: 'Photo Log', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'photo-log read failures must be visible instead of an empty card')
      .toContainText('Inventory service is unavailable')
    await expect(desktop.page.getByRole('alert')).not.toContainText('photos:read')
    failReads = false
    await desktop.page.getByRole('button', { name: 'Retry photo', exact: true }).click()
    await expect(desktop.page.getByRole('alert')).toHaveCount(0)
    const image = desktop.page.getByRole('img', { name: 'Retried toolbox overview', exact: true })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
    await expect(desktop.page.getByRole('link', { name: 'Download', exact: true })).toHaveAttribute('href', `data:image/png;base64,${pngBase64}`)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native photo uploads require confirmed private Storage metadata', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    const response = await fetch(input, init)
    if (String(input).includes('/storage/v1/bucket/photos') && response.ok) {
      const bucket = await response.json()
      delete bucket.public
      return new Response(JSON.stringify(bucket), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return response
  } })
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'unknown-privacy.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const result = await desktop.page.evaluate(async (source) => {
      try { return { photo: await window.api.photos.import(source), error: null } }
      catch (error) { return { photo: null, error: error instanceof Error ? error.message : String(error) } }
    }, path)
    assert.equal(result.photo, null, 'photo uploads must refuse unknown Storage privacy metadata')
    assert.match(result.error ?? '', /Inventory service is unavailable/)
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native project photo picker explains read failures and retries before assigning a log image', { timeout: 180_000 }, async () => {
  let failReads = false
  const desktop = await launchTestDesktop({ storageFetch: async (input, init) => {
    if (failReads && (init?.method ?? 'GET') === 'GET' && String(input).includes('/storage/v1/object/photos/')) {
      return new Response(JSON.stringify({ error: 'Controlled private picker diagnostic' }), { status: 503 })
    }
    return fetch(input, init)
  } })
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'retry-project-picker.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const project = await desktop.page.evaluate(async (reference) => {
      await window.api.photoLog.create({ label: 'Picker toolbox overview', photoEvidenceRef: reference, projectId: null })
      return window.api.projects.create({ name: 'Picker service site', location: null, updatedBy: null, lastUpdatedDate: null })
    }, imported.reference)
    await desktop.page.getByRole('button', { name: /^Projects/ }).click()
    const row = desktop.page.getByRole('row').filter({ hasText: project.name })
    await row.hover()
    await row.getByTitle('Toolbox photos for this project', { exact: true }).click()
    await desktop.page.getByRole('button', { name: 'Add image', exact: true }).first().click()
    const form = desktop.page.getByRole('dialog')
    failReads = true
    await form.getByRole('button', { name: 'From Photo Log', exact: true }).click()
    await expect(form.getByRole('alert'), 'project photo picker read failures must remain visible and retryable')
      .toContainText('Inventory service is unavailable')
    failReads = false
    await form.getByRole('button', { name: 'Retry photo', exact: true }).click()
    await expect(form.getByRole('alert')).toHaveCount(0)
    const image = form.getByRole('img', { name: 'Picker toolbox overview', exact: true })
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(2)
    await form.getByRole('checkbox').check()
    await form.getByRole('button', { name: 'Add 1', exact: true }).click()
    await expect(form).not.toBeVisible()
    assert.equal((await desktop.page.evaluate(() => window.api.photoLog.list()))[0].projectId, project.id,
      'a recovered picker must save the selected original log image to the project')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native handovers reject a signature reference retired by photo cleanup', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'stale-handover-signature.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const result = await desktop.page.evaluate(async (reference) => {
      const project = await window.api.projects.create({ name: 'Stale signature site', location: null, updatedBy: null, lastUpdatedDate: null })
      const entry = await window.api.photoLog.create({ label: 'Removed signature', photoEvidenceRef: reference, projectId: null })
      await window.api.photoLog.delete(entry.id)
      try {
        const handover = await window.api.handovers.create({ projectId: project.id, handoverDate: '2026-11-05',
          movement: { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '', sources: [] },
          handedOverBy: null, receivedBy: null, notes: null, signatureRef: reference, items: [] })
        return { handover, error: null, projectId: project.id }
      } catch (error) { return { handover: null, error: error instanceof Error ? error.message : String(error), projectId: project.id } }
    }, imported.reference)
    assert.equal(result.handover, null, 'handover creation must reject a signature whose object has been retired')
    assert.match(result.error ?? '', /photo.*removed/i)
    assert.deepEqual(await desktop.page.evaluate(() => window.api.handovers.list()), [])
    assert.equal((await desktop.page.evaluate(() => window.api.projects.list())).find((project) => project.id === result.projectId)?.status, 'active')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})

test('native handover and unit photo save use a consistent lock order', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  const control = new PostgresAdapter(desktop.database.connectionString, { schema: desktop.database.schema, maxConnections: 1 })
  const gateClass = randomInt(1, 2_000_000_000)
  const gateKey = randomInt(1, 2_000_000_000)
  let completing: Promise<{ error: string | null }> | undefined
  let editing: Promise<{ error: string | null }> | undefined
  try {
    await signInDesktop(desktop)
    const path = join(desktop.profile, 'concurrent-signature.png')
    writeFileSync(path, Buffer.from(pngBase64, 'base64'))
    const imported = await desktop.page.evaluate((source) => window.api.photos.import(source), path)
    const { unit, project } = await desktop.page.evaluate(async (reference) => {
      const project = await window.api.projects.create({ name: 'Concurrent handover site', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Test', name: 'Concurrent signature kit', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ ...({ itemId: item.id, serialId: 'CONCURRENT-SIGNATURE-1', assignedProjectId: project.id,
        status: 'In Use', auditDate: null, remarks: null, photoEvidenceRef: reference, photoRefs: [reference] }), movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Synthetic responsible person' }, reason: '' } })
      return { unit, project }
    }, imported.reference)
    await desktop.database.db.exec(`CREATE FUNCTION hold_handover_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(${gateClass}, ${gateKey}); RETURN NEW; END $$`)
    await desktop.database.db.exec('CREATE TRIGGER hold_handover_insert BEFORE INSERT ON handovers FOR EACH ROW EXECUTE FUNCTION hold_handover_insert()')
    await control.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(?, ?)', [gateClass, gateKey])
      completing = desktop.page.evaluate(async (input) => {
        try { await window.api.handovers.create(input); return { error: null } }
        catch (error) { return { error: error instanceof Error ? error.message : String(error) } }
      }, { projectId: project.id, handoverDate: '2026-11-05', movement: { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 1, assignedBy: { kind: 'name' as const, name: 'Synthetic responsible person' }, reason: '', sources: [{ unitId: unit.id, expectedRevision: unit.movementRevision, fromProjectId: project.id }] }, handedOverBy: null, receivedBy: null, notes: null,
        signatureRef: imported.reference, items: [{ itemUnitId: unit.id, condition: 'Good', action: HANDOVER_ACTIONS.return, transferProjectId: null }] })
      const deadline = Date.now() + 15_000
      let handoverPid: number | undefined
      while (!handoverPid) {
        const waiting = await tx.queryOne("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND classid = ? AND objid = ? AND NOT granted", [gateClass, gateKey])
        if (waiting) handoverPid = Number(waiting.pid)
        else { if (Date.now() > deadline) throw new Error('Handover INSERT did not reach its controlled database gate.'); await delay(25) }
      }
      editing = desktop.page.evaluate(async (unit) => {
        try {
          await window.api.itemUnits.update(unit.id, { itemId: unit.itemId, serialId: unit.serialId, assignedProjectId: null,
            status: 'Available', auditDate: unit.auditDate, remarks: 'Saved during handover', photoEvidenceRef: unit.photoEvidenceRef, photoRefs: unit.photoRefs })
          return { error: null }
        } catch (error) { return { error: error instanceof Error ? error.message : String(error) } }
      }, unit)
      while (!(await tx.queryOne('SELECT 1 FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid)) LIMIT 1', [handoverPid]))) {
        if (Date.now() > deadline) throw new Error('Concurrent unit edit did not reach its database lock boundary.')
        await delay(25)
      }
    })
    const outcomes = await Promise.all([completing!, editing!])
    assert.deepEqual(outcomes.map((result) => result.error), [null, null],
      'concurrent handover and unit save must both succeed without lock-order aborts')
    assert.equal((await desktop.page.evaluate(() => window.api.handovers.list())).length, 1)
    assert.deepEqual((await desktop.page.evaluate(() => window.api.itemUnits.list({ serialId: 'CONCURRENT-SIGNATURE-1' })))[0].photoRefs, [imported.reference])
    assert.equal(await desktop.page.evaluate((reference) => window.api.photos.read(reference), imported.reference), `data:image/png;base64,${pngBase64}`)
  } catch (error) { throw desktop.redact(error) } finally {
    await Promise.allSettled([completing, editing])
    await control.close()
    await desktop.cleanup()
  }
})
