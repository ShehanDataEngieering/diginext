import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import type { ItemUnitWithDetails } from '../../src/shared/ipc'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

const originals = [
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=',
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAACCAYAAACZgbYnAAAADklEQVR4nGNg+A+CQAQAFfQE/MAaDaIAAAAASUVORK5CYII='
]

test('native historical report preserves originals entered facts gallery order and manual evidence after edits cleanup and restart', { timeout: 180_000 }, async () => {
  const desktop = await launchTestDesktop()
  try {
    await signInDesktop(desktop)
    const paths = originals.map((bytes, i) => { const path = join(desktop.profile, `original-${i}.png`); writeFileSync(path, Buffer.from(bytes, 'base64')); return path })
    const saved = await desktop.page.evaluate(async (paths) => {
      const project = await window.api.projects.create({ name: 'Historical source', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Evidence category', name: 'Original kit', initialStock: 0 })
      const refs = await Promise.all(paths.map((path) => window.api.photos.import(path)))
      const units: ItemUnitWithDetails[] = []
      for (const serialId of ['HISTORY-01', null]) units.push(await window.api.itemUnits.create({ itemId: item.id, serialId, assignedProjectId: project.id,
        status: 'In Use', auditDate: '2026-10-20', remarks: 'Original inspection', photoEvidenceRef: refs[0].reference, photoRefs: refs.map((r) => r.reference),
        movement: { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-10-21', eventOrder: 1, assignedBy: { kind: 'name', name: 'Original responsible' }, reason: '' } }))
      const log = await window.api.photoLog.create({ label: 'Original toolbox', photoEvidenceRef: refs[1].reference, projectId: project.id })
      const handover = await window.api.handovers.create({ projectId: project.id, handoverDate: '2026-11-05', handedOverBy: 'Original sender', receivedBy: 'Original receiver', notes: 'Original handover facts', signatureRef: refs[0].reference,
        items: units.map((unit) => ({ itemUnitId: unit.id, condition: 'Damaged', action: 'Return to stock', transferProjectId: null, remarks: 'Entered condition', auditDate: '2026-11-04' })),
        movement: { requestId: crypto.randomUUID(), eventDate: '2026-11-05', eventOrder: 1, assignedBy: { kind: 'name', name: 'Completion responsible' }, reason: '', sources: units.map((u) => ({ unitId: u.id, fromProjectId: project.id, expectedRevision: u.movementRevision })) } })
      return { project, item, refs, units, log, handover }
    }, paths)
    assert.equal(saved.handover.evidence?.state, 'captured', 'completion must capture original evidence through protected IPC')
    assert.deepEqual(saved.handover.evidence.units.map((entry) => entry.original?.photoRefs), [saved.refs.map((r) => r.reference), saved.refs.map((r) => r.reference)])
    assert.equal(saved.handover.evidence.units[0].original?.photoEvidenceRef, saved.refs[0].reference, 'snapshot must preserve the original gallery cover')
    assert.equal(saved.handover.evidence.units[0].original?.remarks, 'Original inspection')
    assert.equal(saved.handover.evidence.units[0].entered?.remarks, 'Entered condition')
    await desktop.page.evaluate(async (saved) => {
      await window.api.projects.update(saved.project.id, { name: 'Renamed source', location: null, updatedBy: null, lastUpdatedDate: null })
      await window.api.items.update(saved.item.id, { category: 'Changed category', name: 'Changed kit', initialStock: 2 })
      const current = await window.api.itemUnits.list()
      for (const unit of current) {
        await window.api.itemUnits.update(unit.id, { itemId: unit.itemId, serialId: unit.serialId ? 'CHANGED-ID' : null,
          assignedProjectId: null, status: 'Available', auditDate: '2026-11-06', remarks: 'Later edit', photoEvidenceRef: null, photoRefs: [] })
        await window.api.itemUnits.delete(unit.id)
      }
      await window.api.photoLog.delete(saved.log.id)
    }, saved)
    const after = await desktop.page.evaluate(() => window.api.handovers.list())
    assert.deepEqual(after, [saved.handover], 'historical public facts must remain immutable after identity gallery and unit cleanup')
    for (const ref of saved.refs) {
      const bytes = await desktop.page.evaluate((ref) => window.api.photos.read(ref), ref.reference)
      assert.equal(bytes?.split(',')[1], originals[saved.refs.indexOf(ref)], 'public historical photos must retain actual original bytes')
    }
    await desktop.restart()
    await expect(desktop.page.getByRole('button', { name: 'Handovers', exact: true })).toBeVisible()
    await desktop.page.getByRole('button', { name: 'Handovers', exact: true }).click()
    await desktop.page.getByRole('button').filter({ hasText: 'Historical source' }).click()
    await expect(desktop.page.getByText('Original evidence captured at completion', { exact: true })).toBeVisible()
    await expect(desktop.page.getByRole('row').filter({ hasText: 'HISTORY-01' })).toContainText('Original inspection')
    await expect(desktop.page.getByRole('row').filter({ hasText: 'HISTORY-01' }).getByRole('img')).toHaveCount(2)
    await desktop.page.getByTitle('Download to Excel', { exact: true }).click()
    await expect(desktop.page.getByText('Handover exported', { exact: true })).toBeVisible()
    const report = new ExcelJS.Workbook()
    await report.xlsx.readFile(join(desktop.documents, 'Diginext Inventory Exports', 'Handover - Historical source - 2026-11-05.xlsx'))
    const sheet = report.getWorksheet('Handover Report')!
    assert.equal(sheet.getCell('D6').text, 'Historical source')
    const rows: ExcelJS.Row[] = []
    sheet.eachRow((row) => { if (row.getCell(13).text === 'Return to stock') rows.push(row) })
    assert.equal(rows.length, 2)
    assert.deepEqual(rows.map((r) => [r.getCell(8).text, r.getCell(9).text]), [['2026-10-20', 'Original inspection'], ['2026-10-20', 'Original inspection']], 'serialized and quantity-only originals must survive workbook reopening')
    assert.equal(report.getWorksheet('Evidence provenance')!.getCell('E4').text, 'Entered condition')
    const gallery = report.getWorksheet('Item Photos')!
    assert.equal(gallery.getImages().length, 4, 'every ordered gallery original must remain in the exported report')
    assert.deepEqual(gallery.getImages().map((image) => Buffer.from(report.getImage(Number(image.imageId)).buffer!).toString('base64')), [...originals, ...originals])
    assert.equal(report.getWorksheet('Toolbox Photos')!.getCell('B2').text, 'Original toolbox')
  } catch (error) { throw desktop.redact(error) } finally { await desktop.cleanup() }
})
