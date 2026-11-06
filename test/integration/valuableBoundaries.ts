import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { utils, write } from 'xlsx'
import type { ValuableUnit, UnitHistory, KitCapabilities } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'

function workbook(projectId: number, name: string, serial = 'KIT21'): string {
  const book = utils.book_new()
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Category', 'Item Name', 'Quantity', 'Serial Number', 'Initial Audit Date', 'Remarks'], ['Existing kit category', 'Kit', 1, serial, '', 'Imported annotation']]), 'Equipment')
  utils.book_append_sheet(book, utils.aoa_to_sheet([['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', projectId], ['projectName', name], ['exportedAt', '1999-01-01T12:00:00Z']]), '_diginext_meta')
  return (write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer).toString('base64')
}
test('valuable requirements and holds cover edits imports reconcile closeout archive and movement corrections while ordinary photos stay optional', { timeout: 180000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`, path = `/v1/item-units/${r.unit.id}`
    const base = { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: r.p.id, status: 'In Use', auditDate: null, remarks: 'Direct edit', photoEvidenceRef: null }
    assert.equal((await r.request(path, 'PUT', { ...base, movement: r.movement() })).status, 409, 'direct edits cannot bypass valuable outgoing checks')
    const importInput = { fileName: 'Kit import.xlsx', dataBase64: workbook(r.p.id, r.p.name), expectedProjectId: r.p.id, reconcileOnly: false, movement: r.move(r.p.id).movement }
    assert.equal((await r.request('/v1/workbooks/import', 'POST', importInput)).status, 409, 'workbook assignment cannot bypass valuable outgoing checks')
    const ordinary = await r.save<{ id: number }>('/v1/item-units', 'POST', { ...base, serialId: 'ORDINARY21', movement: r.movement(), isValuable: true })
    assert.ok(ordinary.id > 0, 'ordinary assigned units require no photos or kit checklist')
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [{ component: 'Motor', status: 'present' }], exceptionReason: 'Explicit missing evidence exception' }
    assert.equal((await r.request(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check }, 1)).status, 403, 'ordinary staff cannot forge exception approval')
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    const assigned = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)!
    assert.equal(assigned.checks[0].complete, false)
    assert.ok(assigned.checks[0].missingFacts.includes('Unchecked component: Battery'), 'approved exception preserves exactly which expected components were unchecked')
    assert.equal((await r.request(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: r.q.id, check: { ...check, checklistVersion: 0 } })).status, 409, 'outgoing cannot use a stale checklist version')
    await r.save('/v1/workbooks/import', 'POST', { ...importInput, reconcileOnly: true, movement: undefined })
    const beforeReturn = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)!
    assert.equal(beforeReturn.history.revision, 1, 'reconcile-only metadata does not fabricate kit checks or change assignment')
    const archive = { status: 'completed', movement: { ...r.movement({ eventDate: '2026-11-02' }), sources: [{ unitId: r.unit.id, expectedRevision: 1, fromProjectId: r.p.id }, { unitId: ordinary.id, expectedRevision: 1, fromProjectId: r.p.id }] } }
    await r.save(`/v1/projects/${r.p.id}/status`, 'PATCH', archive)
    const held = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)!
    assert.equal(held.holds.length, 1, 'project archive records physical return with a pending hold')
    assert.equal(held.history.unit.assignedProjectId, null)
    const event = r.movement({ expectedRevision: 2, eventDate: '2026-11-03' })
    assert.equal((await r.request(path, 'PUT', { ...base, assignedProjectId: r.q.id, movement: event })).status, 409, 'held direct edits cannot reassign')
    assert.equal((await r.request('/v1/workbooks/import', 'POST', { ...importInput, expectedProjectId: r.q.id, dataBase64: workbook(r.q.id, r.q.name), movement: r.move(r.q.id, event).movement })).status, 409, 'held imports cannot reassign')
    const last = held.history.movements.at(-1)!
    assert.equal((await r.request(path + '/corrections', 'POST', { requestId: randomUUID(), expectedRevision: 2, movementId: last.id, replacement: null, reason: 'Attempted hold bypass' }, 1)).status, 409, 'movement corrections cannot restore a held assignment')
    const first = held.history.movements[0]
    await r.save<UnitHistory>(path + '/corrections', 'POST', { requestId: randomUUID(), expectedRevision: 2, movementId: first.id, replacement: { fromProjectId: null, toProjectId: r.p.id, eventDate: '2026-10-31', eventOrder: 1, assignedBy: first.assignedBy, reason: '' }, reason: 'Earlier actual arrival date' }, 1)
    const corrected = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')).find((u) => u.history.unit.id === r.unit.id)!
    assert.deepEqual(corrected.checks, held.checks, 'reasoned staff movement correction preserves original kit facts')
    assert.equal(corrected.holds.length, 1, 'correction never automatically clears a hold')
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Kit duty' })
    assert.equal((await r.save<KitCapabilities>('/v1/kit-reviewers', 'GET', undefined, 2)).canReview, true)
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: false, reason: 'Kit duty ended' })
    assert.equal((await r.request(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Forged replacement'] }, 2)).status, 403, 'revoked reviewer cannot change checklists with a stale valid token')
    assert.equal((await r.request(root + '/checklist', 'POST', { expectedVersion: 1, components: ['Forged replacement'], isAdmin: true, user_metadata: { reviewer: true } }, 1)).status, 403, 'client metadata cannot grant checklist authority')
  } finally { await r.cleanup() }
})

test('valuable closeout records the incomplete physical return and exports its immutable original kit checklist', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer-approved outgoing exception' } })
    const move = r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' })
    const input = { projectId: r.p.id, handoverDate: move.eventDate, handedOverBy: 'Site', receivedBy: 'Stock', notes: 'Physical return', signatureRef: null,
      items: [{ itemUnitId: r.unit.id, condition: 'Damaged', action: 'Return to stock', transferProjectId: null }], movement: { ...move, sources: [{ unitId: r.unit.id, expectedRevision: 1, fromProjectId: r.p.id }] } }
    const response = await r.request('/v1/handovers', 'POST', input)
    assert.equal(response.status, 201, 'closeout must retain a real physical return despite missing kit checks')
    const saved = await response.json()
    assert.equal(saved.evidence.units[0].kitCheck.complete, false, 'completed handover retains explicit incomplete kit evidence')
    const current = (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0]
    assert.equal(current.holds.length, 1, 'closeout creates a hold before any reassignment')
    await r.save(root + '/checklist', 'POST', { expectedVersion: 1, components: ['New current components'] })
    await r.save(`/v1/item-units/${r.unit.id}`, 'PUT', { itemId: r.item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Retired-Damaged', auditDate: null, remarks: 'Retired later', photoEvidenceRef: null, photoRefs: [] })
    const file = await r.save<{ dataBase64: string }>(`/v1/workbooks/handovers/${saved.id}`, 'POST', {})
    const { default: ExcelJS } = await import('exceljs')
    const report = new ExcelJS.Workbook()
    await report.xlsx.load(Buffer.from(file.dataBase64, 'base64') as unknown as Parameters<typeof report.xlsx.load>[0])
    const kit = report.getWorksheet('Kit condition checks')!
    assert.equal(kit.getCell('D2').text, 'Motor', 'reopened completed workbook preserves the original checklist after edits and retirement')
    assert.equal(kit.getCell('E2').text, 'unchecked')
    assert.ok(kit.getCell('F2').text.includes('Overview photo missing'))
  } finally { await r.cleanup() }
})
