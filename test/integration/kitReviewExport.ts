import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import ExcelJS from 'exceljs'
import type { Handover, ValuableUnit, WorkbookFile } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
test('historical handover export retains original evidence and every appended correction after gallery checklist changes and retirement', { timeout: 180000 }, async () => {
  const r = await valuableFixture({ prepareDatabase: addKitReviews })
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    const original = await r.save<{reference:string}>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Available', auditDate: null, remarks: 'Original before handover', photoRefs: [original.reference], photoEvidenceRef: original.reference })
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [original.reference], overviewConfirmed: true, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: null } })
    const event = r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' })
    const saved = await r.save<Handover>('/v1/handovers', 'POST', { projectId: r.p.id, handoverDate: event.eventDate, handedOverBy: 'Site', receivedBy: 'Stock', notes: 'Original handover', signatureRef: null, items: [{ itemUnitId: r.unit.id, condition: 'Damaged', action: 'Return to stock', transferProjectId: null }], movement: { ...event, sources: [{ unitId: r.unit.id, expectedRevision: 1, fromProjectId: r.p.id }] } })
    const held = (await r.save<ValuableUnit[]>('/v1/valuable-units','GET'))[0]
    async function exportBook() { const file = await r.save<WorkbookFile>(`/v1/workbooks/handovers/${saved.id}`, 'POST', {}); const b=new ExcelJS.Workbook(); await b.xlsx.load(Buffer.from(file.dataBase64,'base64') as unknown as Parameters<typeof b.xlsx.load>[0]);return b }
    const before = await exportBook()
    const added = await r.save<{reference:string}>('/v1/photos', 'POST', { extension: '.png', dataBase64: png })
    for (const version of [0,1]) await r.save(root + '/corrections', 'POST', { requestId: randomUUID(), checkRequestId: event.requestId, expectedVersion: version, reason: `Reason ${version+1}`, condition: `Recorded corrected condition ${version+1}`, answers: [{ component: 'Motor', status: version === 0 ? 'missing' : 'present' }], photoRefs: [added.reference] }, 1)
    const current = (await r.save<ValuableUnit[]>('/v1/valuable-units','GET'))[0]
    assert.deepEqual(current.checks, held.checks, 'appended history cannot replace original handover checks')
    assert.equal(current.holds.length, 1, 'reasoned corrections cannot implicitly release the hold')
    await r.save(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Different current component'] })
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Retired-Damaged', auditDate: null, remarks: 'Later retirement', photoRefs: [], photoEvidenceRef: null })
    for (const reference of [original.reference, added.reference]) {
      await r.request(`/v1/photos/${reference}`, 'DELETE')
      const photo=await r.save<string>(`/v1/photos/${reference}`,'GET')
      assert.equal(photo?.split(',')[1], png, 'historical original and appended photo ownership must survive gallery cleanup and retirement')
    }
    const after = await exportBook()
    assert.deepEqual(after.getWorksheet('Kit condition checks')!.getSheetValues(),before.getWorksheet('Kit condition checks')!.getSheetValues(), 'reopened workbook must retain the original checklist worksheet unchanged')
    const history = after.getWorksheet('Kit review history')
    assert.ok(history, 'reopened historical export must include separately appended check corrections')
    const values=JSON.stringify(history.getSheetValues())
    assert.ok(values.includes('Recorded corrected condition 1') && values.includes('Recorded corrected condition 2'), 'historical export must retain all correction versions')
    assert.ok(values.includes(r.staff.email), 'historical export includes authenticated correction actors')
    assert.deepEqual((await r.save<Handover[]>('/v1/handovers','GET'))[0], saved, 'corrections must never rewrite the completed handover snapshot')
  } finally { await r.cleanup() }
})
