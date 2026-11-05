import assert from 'node:assert/strict'
import { test } from 'node:test'
import { utils, write } from 'xlsx'
import { unitStayFixture } from '../support/unitStays'

test('manual import detects a departed captured identity and an uncaptured project arrival before changing quantity', { timeout: 120_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const manual = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: null, movement: f.event(0, null, '2026-11-02') })
    const input = { fileName: 'Captured manual.xlsx', dataBase64: equipmentWorkbook(f.a.id, 'Equipment A', [['Tools', 'History drill', 1, '', '', 'Counted equipment']]),
      movement: { ...f.event(1, f.a.id, '2026-11-04'), sources: [f.unit.id, manual.id].map((unitId) => ({ unitId, expectedRevision: 1, fromProjectId: f.a.id })) } }
    await f.json(`/v1/item-units/${manual.id}`, 'PUT', { ...f.unitInput, serialId: null, assignedProjectId: f.b.id, movement: f.event(1, f.a.id, '2026-11-03') })
    let before = await f.state()
    assert.equal((await f.request('/v1/workbooks/import', 'POST', input)).status, 409, 'manual import must validate a captured source even after it left the target project')
    assert.deepEqual(await f.state(), before)
    const refreshed = await f.json('/v1/item-units')
    const next = { ...input, movement: { ...f.event(0, null, '2026-11-04'), sources: refreshed.map((u: { id: number; movementRevision: number; assignedProjectId: number | null }) => ({ unitId: u.id, expectedRevision: u.movementRevision, fromProjectId: u.assignedProjectId })) } }
    await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'UNCAPTURED-12', movement: f.event(0, null, '2026-11-03') })
    before = await f.state()
    assert.equal((await f.request('/v1/workbooks/import', 'POST', next)).status, 409, 'manual import must reject an uncaptured current project identity')
    assert.deepEqual(await f.state(), before)
  } finally { await f.cleanup() }
})

test('archive rejects captured sources after every selected unit has concurrently left the project', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const archive = { status: 'completed', movement: { ...f.event(1, f.a.id, '2026-11-04'), sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    await f.json(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(1, f.a.id, '2026-11-03') })
    assert.equal((await f.json(`/v1/item-units?projectId=${f.a.id}`)).length, 0, 'real departure must qualify the now-empty archive source')
    const before = await f.state()
    assert.equal((await f.request(`/v1/projects/${f.a.id}/status`, 'PATCH', archive)).status, 409, 'empty current project must not accept a stale nonempty archive source set')
    assert.deepEqual(await f.state(), before)
  } finally { await f.cleanup() }
})

test('stale workbook intent conflicts when a concurrent move already reached its target project', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const stale = { fileName: 'Stale import.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [['Tools', 'History drill', 1, 'HTTP-12', '02/10/2026', 'Stale workbook metadata']]),
      movement: { ...f.event(1, f.a.id, '2026-11-04'), sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    await f.json(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(1, f.a.id, '2026-11-03') })
    const before = await f.state()
    assert.equal((await f.request('/v1/workbooks/import', 'POST', stale)).status, 409, 'a consumed workbook source must conflict before same-project annotations')
    assert.deepEqual(await f.state(), before, 'stale import must preserve inspection metadata and public history')
  } finally { await f.cleanup() }
})

test('stale edit cannot become annotation after a concurrent move reaches its requested destination', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const stale = { ...f.unitInput, assignedProjectId: f.b.id, remarks: 'Stale edit must not overwrite metadata', movement: f.event(1, f.a.id, '2026-11-04') }
    await f.json(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(1, f.a.id, '2026-11-03') })
    const before = await f.state()
    assert.equal((await f.request(f.path, 'PUT', stale)).status, 409, 'a consumed edit source must conflict even after its destination is current')
    assert.equal((await f.request(f.path, 'PUT', { ...stale, movement: f.event(1, f.b.id, '2026-11-04') })).status, 409, 'same-destination edit must reject stale revision with matching source')
    assert.equal((await f.request(f.path, 'PUT', { ...stale, movement: f.event(2, f.a.id, '2026-11-04') })).status, 409, 'same-destination edit must reject stale source with current revision')
    assert.deepEqual(await f.state(), before, 'stale edit must preserve current metadata and dated history')
  } finally { await f.cleanup() }
})

test('assigned creation completion retries without another internal identity or movement and rejects reused intent', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const before = await f.state()
    assert.deepEqual(await f.json('/v1/item-units', 'POST', f.unitInput), f.unit, 'completed creation must return its saved identity on exact retry')
    assert.equal((await f.request('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'REUSED-INTENT-12' })).status, 409)
    assert.deepEqual(await f.state(), before, 'creation retries must preserve current units and public stays')
    assert.equal((await f.history()).movements.length, 1)
  } finally { await f.cleanup() }
})

test('editing assignment records departure arrival person actor and metadata in public history', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    assert.equal((await f.request(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(0, f.a.id, '2026-11-03') })).status, 409, 'edit must reject stale revision even when source matches')
    assert.equal((await f.request(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(1, null, '2026-11-03') })).status, 409, 'edit must reject stale source even when revision matches')
    const input = { ...f.unitInput, assignedProjectId: f.b.id, remarks: 'Edited independently', movement: f.event(1, f.a.id, '2026-11-03') }
    const saved = await f.json(f.path, 'PUT', input)
    assert.equal(saved.unit.assignedProjectId, f.b.id, 'existing edit must save assignment before history assertion')
    const h = await f.history()
    assert.equal(h.movements.length, 2, 'edit must append one movement instead of silently replacing current assignment')
    assert.equal(h.stays[0].days, 1, 'Monday Tuesday edit must close the first stay at one day')
    assert.equal(h.stays[1].arrival.assignedBy?.name, 'Responsible equipment person')
    assert.equal(h.stays[1].arrival.entryActor, f.account.email, 'actor must remain verified independently of responsible person')
    assert.equal(h.unit.remarks, 'Edited independently')
    assert.equal(h.unit.auditDate, '2026-10-01', 'inspection date must not become the movement date')
    const project = await f.json(`/v1/projects/${f.a.id}/unit-history`)
    assert.equal(project[0].stays[0].departure.eventDate, '2026-11-03', 'departed equipment must remain in project history')
  } finally { await f.cleanup() }
})

test('bulk transfer and explicit return preserve separate repeated visits and same-day zero', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: null, movement: f.event(0, null, '2026-11-02') })
    const move = async (ids: number[], revision: number, from: number | null, to: number | null, date: string, order: number) => {
      const event = f.event(revision, from, date, order)
      return f.json('/v1/item-units/move', 'POST', { unitIds: ids, toProjectId: to, date, transferredBy: 'Transport label', authorizedBy: null, notes: 'Manual batch',
        movement: { ...event, sources: ids.map((unitId) => ({ unitId, expectedRevision: revision, fromProjectId: from })) } })
    }
    assert.equal((await move([f.unit.id, second.id], 1, f.a.id, f.b.id, '2026-11-03', 1)).movedCount, 2)
    let h = await f.history()
    assert.equal(h.movements.length, 2, 'bulk transfer must append history for every moved internal identity')
    assert.deepEqual(h.movements.map((m) => m.eventOrder), [1, 1], 'explicit event orders must preserve the entered values independently of entry time')
    assert.equal((await f.json(`/v1/item-units/${second.id}/history`)).movements.length, 2, 'quantity-only internal identity must retain history without a visible serial')
    await move([f.unit.id], 2, f.b.id, null, '2026-11-03', 2)
    await move([f.unit.id], 3, null, f.a.id, '2026-11-03', 3)
    await move([f.unit.id], 4, f.a.id, null, '2026-11-04', 1)
    h = await f.history()
    assert.deepEqual(h.movements.map((m) => m.eventOrder), [1, 1, 2, 3, 1], 'explicit event orders must preserve the entered values independently of entry time')
    assert.deepEqual(h.stays.map((s) => s.days), [1, 0, 1], 'repeat visits remain separate and same-day stays count zero')
    assert.equal(h.totals.find((t) => t.projectId === f.a.id)?.knownDays, 2, 'project total sums separate visits')
    assert.equal(h.unit.assignedProjectId, null)
  } finally { await f.cleanup() }
})

test('completed batch retry returns one logical result and rejects changed payload or stale sources', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const event = f.event(1, f.a.id, '2026-11-03')
    const input = { unitIds: [f.unit.id], toProjectId: f.b.id, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    const first = await f.json('/v1/item-units/move', 'POST', input)
    const retried = await f.request('/v1/item-units/move', 'POST', input)
    assert.equal(retried.status, 200, 'exact completed retry must succeed without a second movement')
    assert.deepEqual(await retried.json(), first)
    let h = await f.history()
    assert.equal(h.movements.length, 2, 'retry must not append a duplicate movement')
    assert.equal(h.revision, 2, 'retry must not advance the unit revision')
    assert.equal((await f.request('/v1/item-units/move', 'POST', { ...input, notes: 'Different payload' })).status, 409, 'same request ID with changed payload must conflict')
    const fresh = { ...input, movement: { ...input.movement, requestId: f.event(1, f.a.id, event.eventDate).requestId } }
    assert.equal((await f.request('/v1/item-units/move', 'POST', fresh)).status, 409, 'stale source and revision must conflict')
    fresh.movement.sources[0] = { unitId: f.unit.id, expectedRevision: 2, fromProjectId: f.a.id }
    assert.equal((await f.request('/v1/item-units/move', 'POST', fresh)).status, 409, 'matching revision cannot authorize a stale source')
    fresh.movement.sources[0] = { unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.b.id }
    assert.equal((await f.request('/v1/item-units/move', 'POST', fresh)).status, 409, 'matching source cannot authorize stale revision')
    h = await f.history()
    assert.equal(h.movements.length, 2)
  } finally { await f.cleanup() }
})

test('migration preserves legacy unknown starts and incomplete totals across a later known visit', { timeout: 90_000 }, async () => {
  let legacyId = 0
  let legacyProject = 0
  const f = await unitStayFixture(undefined, async (db) => {
    const { migrations } = await import('../../src/main/db/migrations')
    await db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT NOW())')
    for (const migration of migrations.filter((m) => m.version >= 2 && m.version <= 6)) {
      await migration.up(db)
      await db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)', [migration.version, migration.name])
    }
    legacyProject = Number((await db.query("INSERT INTO projects(name,status) VALUES ('Legacy equipment','active') RETURNING id")).lastInsertRowid)
    const item = (await db.query("INSERT INTO items(category,name,initial_stock) VALUES ('Legacy','Known inspection only',1) RETURNING id")).lastInsertRowid
    legacyId = (await db.query("INSERT INTO item_units(item_id,assigned_project_id,status,audit_date) VALUES (?,?,'In Use','1980-01-01') RETURNING id", [item, legacyProject])).lastInsertRowid
  })
  try {
    const path = `/v1/item-units/${legacyId}/history`
    const response = await f.request(path)
    assert.equal(response.status, 200, 'upgraded legacy assignment must expose public history without inventing dates')
    let h = await response.json()
    assert.equal(h.stays[0].arrival.eventDate, null)
    assert.equal(h.stays[0].days, null, 'unknown duration must never become zero')
    assert.equal(h.stays[0].arrival.assignedBy, null, 'legacy responsible person must not be invented')
    const move = async (revision: number, from: number | null, to: number | null, date: string, order: number) => f.json('/v1/item-units/move', 'POST', {
      unitIds: [legacyId], toProjectId: to, date, transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...f.event(revision, from, date, order), sources: [{ unitId: legacyId, expectedRevision: revision, fromProjectId: from }] }
    })
    await move(1, legacyProject, null, '2026-11-02', 1)
    await move(2, null, legacyProject, '2026-11-02', 2)
    await move(3, legacyProject, null, '2026-11-03', 1)
    h = await f.json(path)
    assert.deepEqual(h.stays.map((s: { days: number | null }) => s.days), [null, 1])
    assert.deepEqual(h.totals, [{ projectId: legacyProject, projectName: 'Legacy equipment', knownDays: 1, incomplete: true }])
  } finally { await f.cleanup() }
})

test('conflicting backdate requires a separately saved audited correction preserving originals and validating chain', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const returned = f.event(1, f.a.id, '2026-11-04', 2)
    await f.json('/v1/item-units/move', 'POST', { unitIds: [f.unit.id], toProjectId: null, date: returned.eventDate, transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...returned, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } })
    let h = await f.history()
    const original = h.movements[1]
    const backdate = { ...f.unitInput, assignedProjectId: f.b.id, movement: { ...f.event(2, null, '2026-11-03'), reason: 'A typed reason is not a correction' } }
    assert.equal((await f.request(f.path, 'PUT', backdate)).status, 409, 'conflicting backdate must be refused before a separately saved correction')
    const correction = { requestId: f.event(2, null, '2026-11-02').requestId, expectedRevision: 2, movementId: original.id,
      replacement: { ...original, eventDate: '2026-11-02' }, reason: 'Recovered actual return date' }
    const response = await f.request(`${f.path}/corrections`, 'POST', correction)
    assert.equal(response.status, 200, 'unit history must support a separately saved audited correction')
    h = await response.json()
    assert.equal(h.originalMovements[1].eventDate, '2026-11-04', 'original movement must survive correction')
    assert.equal(h.corrections[0].entryActor, f.account.email)
    assert.equal(h.corrections[0].reason, 'Recovered actual return date')
    assert.equal(h.stays[0].days, 0)
    await f.json(f.path, 'PUT', { ...backdate, movement: { ...backdate.movement, expectedRevision: 3 } })
    h = await f.history()
    assert.equal(h.unit.assignedProjectId, f.b.id, 'backdated move is saveable only after correction resolved chronology')
    const invalid = { ...correction, requestId: f.event(4, null, '2026-11-02').requestId, expectedRevision: 4,
      replacement: { ...original, eventDate: '2026-11-02', fromProjectId: f.b.id } }
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', invalid)).status, 409, 'correction must validate the full effective source chain')
    h = await f.json(`${f.path}/corrections`, 'POST', { requestId: f.event(4, null, '2026-11-03').requestId, expectedRevision: 4, movementId: h.movements[2].id, replacement: null, reason: 'Duplicate paper handover was entered' })
    assert.equal(h.unit.assignedProjectId, null, 'audited void must update current assignment consistently')
    assert.equal(h.originalMovements.length, 3, 'void preserves original movements')
    assert.equal(h.corrections.length, 2)
  } finally { await f.cleanup() }
})

function equipmentWorkbook(projectId: number, projectName: string, rows: (string | number)[][]): string {
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    ['Category', 'Item Name', 'Quantity', 'Serial Number', 'Initial Audit Date', 'Remarks'], ...rows
  ]), 'Equipment')
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    ['key', 'value'], ['format', 'diginext-project-inventory-v1'], ['projectId', projectId], ['projectName', projectName], ['exportedAt', '1999-01-01T12:00:00Z']
  ]), '_diginext_meta')
  return (write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer).toString('base64')
}

test('workbook reconciliation records existing serialized and manual assignments while reconcile-only annotates safely', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const event = f.event(1, f.a.id, '2026-11-03')
    const input = { fileName: 'Equipment.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [
      ['Tools', 'History drill', 1, 'HTTP-12', '01/10/2026', 'Moved'],
      ['Tools', 'New saw', 1, 'WB-12', '01/10/2026', 'New serial'],
      ['Manual', 'Gloves', 2, '', '', 'Manual quantity']
    ]), movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    const imported = await f.json('/v1/workbooks/import', 'POST', input)
    assert.equal(imported.transfersCreated, 1, 'real reconciler must move the existing serialized unit')
    assert.equal(imported.unitsAdded, 3)
    assert.equal((await f.history()).movements.length, 2, 'workbook transfer must not bypass movement history')
    const units = await f.json(`/v1/item-units?projectId=${f.b.id}`)
    assert.equal(units.length, 4)
    for (const unit of units.filter((u: { id: number }) => u.id !== f.unit.id)) {
      const h = await f.json(`/v1/item-units/${unit.id}/history`)
      assert.equal(h.movements.length, 1, 'new serialized and manual import identities require one initial stay')
      assert.equal(h.movements[0].eventDate, '2026-11-03', 'workbook audit/export dates are not movement dates')
    }
    const before = await Promise.all(units.map((u: { id: number }) => f.json(`/v1/item-units/${u.id}/history`)))
    const annotated = await f.json('/v1/workbooks/import', 'POST', { fileName: 'Annotated.xlsx', expectedProjectId: f.b.id, reconcileOnly: true,
      dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [['Tools', 'History drill', 1, 'HTTP-12', '02/10/2026', 'Annotation only'], ['Tools', 'New saw', 1, 'UNKNOWN', '', 'Skip']]) })
    assert.equal(annotated.unitsUpdated, 1)
    assert.equal(annotated.unitsSkipped, 1)
    const after = await Promise.all(units.map((u: { id: number }) => f.json(`/v1/item-units/${u.id}/history`)))
    assert.deepEqual(after.map((h) => [h.revision, h.movements]), before.map((h) => [h.revision, h.movements]), 'annotation must not add movements or change revisions')
    assert.equal(after.find((h) => h.unit.id === f.unit.id).unit.auditDate, '2026-10-02')
  } finally { await f.cleanup() }
})

test('handover closeout records returns retirement and transfers with actual event history and exact retry', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'RETIRE-12', movement: f.event(0, null, '2026-11-02') })
    const manual = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: null, movement: f.event(0, null, '2026-11-02') })
    const input = { projectId: f.a.id, handoverDate: '2026-11-03', handedOverBy: 'Transport sender', receivedBy: 'Transport receiver', notes: 'Closeout 12', signatureRef: null,
      items: [
        { itemUnitId: f.unit.id, action: 'Return to stock', condition: 'Good', transferProjectId: null, remarks: 'Returned metadata', auditDate: '2026-10-02' },
        { itemUnitId: second.id, action: 'Retire / Dispose', condition: 'Broken', transferProjectId: null },
        { itemUnitId: manual.id, action: 'Transfer to another project', condition: 'Good', transferProjectId: f.b.id }
      ], movement: { ...f.event(1, f.a.id, '2026-11-03'), sources: [f.unit.id, second.id, manual.id].map((unitId) => ({ unitId, expectedRevision: 1, fromProjectId: f.a.id })) } }
    const saved = await f.json('/v1/handovers', 'POST', input)
    assert.equal(saved.items.length, 3)
    assert.equal((await f.history()).movements.length, 2, 'handover return must append history in the closeout transaction')
    const retired = await f.json(`/v1/item-units/${second.id}/history`)
    assert.equal(retired.unit.status, 'Retired-Damaged')
    assert.equal(retired.unit.retiredFromProjectId, f.a.id)
    assert.equal(retired.stays[0].days, 1)
    const transferred = await f.json(`/v1/item-units/${manual.id}/history`)
    assert.equal(transferred.unit.assignedProjectId, f.b.id)
    assert.equal(transferred.movements.length, 2, 'closeout transfer of manual identity must append history')
    assert.equal(transferred.movements[1].assignedBy.name, 'Responsible equipment person')
    assert.equal((await f.history()).unit.auditDate, '2026-10-02')
    assert.equal((await f.json('/v1/projects')).find((p: { id: number }) => p.id === f.a.id).status, 'completed')
    const retried = await f.json('/v1/handovers', 'POST', input)
    assert.equal(retried.id, saved.id, 'exact closeout retry must return the same logical handover')
    assert.equal((await f.json('/v1/handovers')).length, 1)
  } finally { await f.cleanup() }
})

test('project archive returns equipment with explicit event date and history in the project transaction', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const input = { status: 'completed', movement: { ...f.event(1, f.a.id, '2026-11-03'), sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    assert.equal((await f.json(`/v1/projects/${f.a.id}/status`, 'PATCH', input)).status, 'completed')
    const h = await f.history()
    assert.equal(h.unit.assignedProjectId, null, 'existing archive return must qualify before history assertion')
    assert.equal(h.movements.length, 2, 'archive must append equipment return history')
    assert.equal(h.stays[0].days, 1)
    assert.equal(h.movements[1].eventDate, '2026-11-03', 'archive must use entered actual date instead of entry timestamp')
    assert.equal((await f.json('/v1/transfers'))[0].date, '2026-11-03')
    assert.equal((await f.json(`/v1/projects/${f.a.id}/unit-history`))[0].stays[0].departure.assignedBy.name, 'Responsible equipment person')
    await f.json(`/v1/projects/${f.a.id}/status`, 'PATCH', input)
    assert.equal((await f.history()).movements.length, 2)
  } finally { await f.cleanup() }
})

test('manual quantity reduction preserves removed identities and closed stays while updating current stock', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const imported = await f.json('/v1/workbooks/import', 'POST', { fileName: 'Manual.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [['Manual', 'Counted gloves', 2, '', '', 'Quantity']]),
      movement: { ...f.event(0, null, '2026-11-02'), sources: [] } })
    assert.equal(imported.unitsAdded, 2)
    const units = await f.json(`/v1/item-units?projectId=${f.b.id}`)
    const input = { fileName: 'Manual.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [['Manual', 'Counted gloves', 1, '', '', 'Quantity']]),
      movement: { ...f.event(1, f.b.id, '2026-11-03'), sources: units.map((u: { id: number }) => ({ unitId: u.id, expectedRevision: 1, fromProjectId: f.b.id })) } }
    const response = await f.request('/v1/workbooks/import', 'POST', input)
    assert.equal(response.status, 200, 'manual quantity decrease must remain a valid real reconciliation with history')
    const summary = await response.json()
    assert.equal(summary.unitsRemoved, 1)
    const remaining = await f.json(`/v1/item-units?projectId=${f.b.id}`)
    assert.equal(remaining.length, 1)
    const removed = units.find((u: { id: number }) => u.id !== remaining[0].id)
    const h = await f.json(`/v1/item-units/${removed.id}/history`)
    assert.equal(h.unit.removedFromInventory, true, 'removed manual identity remains available in historical views')
    assert.equal(h.unit.serialId, null)
    assert.equal(h.unit.assignedProjectId, null)
    assert.equal(h.stays[0].days, 1)
    const items = await f.json('/v1/items')
    assert.equal(items.find((i: { name: string }) => i.name === 'Counted gloves').initialStock, 1)
    const dashboard = await f.json('/v1/dashboard')
    assert.equal(dashboard.rows.find((i: { name: string }) => i.name === 'Counted gloves').totalUnits, 1, 'removed historical identity must not inflate current stock')
    assert.deepEqual(await f.json('/v1/workbooks/import', 'POST', input), summary, 'same-input retries retain the original quantity result')
    assert.equal((await f.json(`/v1/projects/${f.b.id}/unit-history`)).length, 2)
  } finally { await f.cleanup() }
})

test('trusted legacy seeding after upgrade marks earlier gaps and unknown starts without using audit date', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture(undefined, undefined, async (db) => {
    const { seedFromMasterInventory } = await import('../../src/main/db/seed')
    await seedFromMasterInventory(db, {
      projects: [{ name: 'Seed legacy site', location: null, updatedBy: null, lastUpdatedDate: '2026-10-01' }],
      items: [{ itemNo: '1', category: 'Legacy', name: 'Seed equipment', initialStock: 2 }],
      units: [
        { itemNo: '1', projectName: 'Seed legacy site', serialId: 'SEED-12', auditDate: '1980-01-01', remarks: 'Inspection only', status: 'In Use' },
        { itemNo: '1', projectName: null, serialId: 'SEED-AVAILABLE-12', auditDate: '1980-01-01', remarks: null, status: 'Available' }
      ]
    })
  })
  try {
    const unit = (await f.json('/v1/item-units?serialId=SEED-12'))[0]
    const h = await f.json(`/v1/item-units/${unit.id}/history`)
    assert.equal(h.earlierHistoryUnknown, true, 'legacy intake must disclose earlier history gaps')
    assert.equal(h.stays[0].arrival.eventDate, null, 'legacy inspection date cannot become arrival')
    assert.equal(h.stays[0].arrival.entryTime, null, 'setup time cannot become historical entry time')
    assert.equal(h.stays[0].arrival.assignedBy, null)
    assert.equal(h.stays[0].days, null)
    assert.equal(h.totals[0].incomplete, true)
    const available = (await f.json('/v1/item-units?serialId=SEED-AVAILABLE-12'))[0]
    const gap = await f.json(`/v1/item-units/${available.id}/history`)
    assert.equal(gap.earlierHistoryUnknown, true, 'available legacy unit must not imply complete earlier history')
    assert.deepEqual(gap.movements, [])
  } finally { await f.cleanup() }
})

test('ongoing equipment days follow Stockholm midnight and DST independently of the host timezone', { timeout: 90_000 }, async () => {
  let instant = Date.parse('2026-11-02T23:30:00Z')
  const f = await unitStayFixture(() => instant)
  try {
    let h = await f.history()
    assert.equal(h.today, '2026-11-03', 'Stockholm civil today must differ from UTC at the boundary')
    assert.equal(h.stays[0].days, 1)
    instant = Date.parse('2026-11-03T23:30:00Z')
    h = await f.history()
    assert.equal(h.stays[0].days, 2, 'ongoing equipment days must refresh to Stockholm today')
    instant = Date.parse('2026-03-29T22:30:00Z')
    const dst = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'DST-12', movement: f.event(0, null, '2026-03-29') })
    const history = await f.json(`/v1/item-units/${dst.id}/history`)
    assert.equal(history.today, '2026-03-30')
    assert.equal(history.stays[0].days, 1, 'DST must count civil days rather than elapsed hours')
  } finally { await f.cleanup() }
})

test('responsible account snapshot is provider verified separate from actor and survives deletion with exact saved retry', { timeout: 90_000 }, async () => {
  const { createTestAccount } = await import('../support/authAccount')
  const f = await unitStayFixture()
  const responsible = await createTestAccount()
  try {
    const input = { ...f.unitInput, assignedProjectId: f.b.id, movement: { ...f.event(1, f.a.id, '2026-11-03'), assignedBy: { kind: 'account', accountId: responsible.id, name: 'Caller forged name' } }, entryActor: 'Forged actor', entryTime: '2001-01-01' }
    await f.json(f.path, 'PUT', input)
    let h = await f.history()
    assert.equal(h.movements[1].assignedBy?.name, responsible.email, 'snapshot must come from trusted account provider')
    assert.equal(h.movements[1].entryActor, f.account.email, 'actor must come from independently verified identity')
    assert.notEqual(h.movements[1].entryActor, responsible.email)
    assert.notEqual(h.movements[1].entryTime?.slice(0, 10), '2001-01-01')
    const invalid = { ...input, assignedProjectId: null, movement: { ...f.event(2, f.b.id, '2026-11-04'), assignedBy: { kind: 'account', accountId: '00000000-0000-0000-0000-000000000000', name: 'Not verified' } } }
    assert.equal((await f.request(f.path, 'PUT', invalid)).status, 400, 'nonexistent responsible account must not be snapshotted')
    assert.deepEqual(await f.history(), h, 'failed provider lookup must leave metadata and history unchanged')
    const correction = await f.json(`${f.path}/corrections`, 'POST', { requestId: f.event(2, null, '2026-11-02').requestId, expectedRevision: 2,
      movementId: h.movements[1].id, replacement: { ...h.movements[1], eventDate: '2026-11-02', eventOrder: 2, assignedBy: { kind: 'account', accountId: responsible.id, name: 'Untrusted correction name' } }, reason: 'Recovered same-day transfer date' })
    assert.equal(correction.corrections[0].replacement.assignedBy.name, responsible.email, 'correction snapshot must come from trusted account provider')
    assert.equal(correction.corrections[0].entryActor, f.account.email)
    h = await f.history()
    await responsible.cleanup()
    assert.equal((await f.request(f.path, 'PUT', input)).status, 200, 'saved retry must not depend on a later deleted responsible account')
    assert.deepEqual(await f.history(), h, 'exact retry after account deletion must not duplicate or rewrite snapshot')
  } finally { await responsible.cleanup(); await f.cleanup() }
})

test('concurrent equipment requests protect the actual source and revision after a qualified overlap', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const firstEvent = f.event(1, f.a.id, '2026-11-03', 1)
    const body = (event: typeof firstEvent, target: number | null) => ({ unitIds: [f.unit.id], toProjectId: target, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } })
    await f.database.db.exec(`CREATE SEQUENCE concurrency_marker;
      CREATE FUNCTION overlap_unit_movement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.request_id = '${firstEvent.requestId}' THEN PERFORM nextval('concurrency_marker'); PERFORM pg_sleep(1); END IF; RETURN NEW; END $$;
      CREATE TRIGGER overlap_unit_movement BEFORE INSERT ON item_unit_movements FOR EACH ROW EXECUTE FUNCTION overlap_unit_movement()`)
    const first = f.request('/v1/item-units/move', 'POST', body(firstEvent, f.b.id))
    const deadline = Date.now() + 10_000
    while (!(await f.database.db.queryOne('SELECT is_called FROM concurrency_marker'))?.is_called && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM concurrency_marker'))?.is_called, true, 'first real movement must reach the overlap seam')
    const second = f.request('/v1/item-units/move', 'POST', body(f.event(1, f.a.id, '2026-11-03', 2), null))
    assert.deepEqual((await Promise.all([first, second])).map((r) => r.status), [200, 409], 'only one concurrent completion may consume the source revision')
    const h = await f.history()
    assert.equal(h.movements.length, 2)
    assert.equal(h.unit.assignedProjectId, f.b.id)
  } finally { await f.cleanup() }
})

test('qualified mid-batch database fault rolls back current units histories stock transfers and receipt then retries identically', { timeout: 120_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const manual = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: null, movement: f.event(0, null, '2026-11-02') })
    const event = f.event(1, f.a.id, '2026-11-03')
    const input = { unitIds: [f.unit.id, manual.id], toProjectId: f.b.id, date: event.eventDate, transferredBy: 'Transport sender', authorizedBy: null, notes: 'Fault-qualified batch',
      movement: { ...event, sources: [f.unit.id, manual.id].map((unitId) => ({ unitId, expectedRevision: 1, fromProjectId: f.a.id })) } }
    const before = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE batch_fault_marker;
      CREATE FUNCTION fail_late_unit_move() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${manual.id} AND NEW.assigned_project_id = ${f.b.id} THEN
          IF (SELECT count(*) FROM item_unit_movements WHERE request_id = '${event.requestId}') <> 2 OR
             NOT EXISTS (SELECT 1 FROM item_units WHERE id = ${f.unit.id} AND assigned_project_id = ${f.b.id}) OR
             NOT EXISTS (SELECT 1 FROM transfers WHERE serial_id = 'HTTP-12' AND to_project_id = ${f.b.id}) THEN RAISE EXCEPTION 'unqualified fault seam'; END IF;
          PERFORM nextval('batch_fault_marker'); RAISE EXCEPTION 'qualified late unit failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_late_unit_move BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION fail_late_unit_move()`)
    const failed = await f.request('/v1/item-units/move', 'POST', input)
    assert.equal(failed.status, 503)
    assert.deepEqual(await failed.json(), { error: 'Inventory service is unavailable. Try again shortly.' })
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM batch_fault_marker'))?.is_called, true, 'owned fault must qualify earlier actual history and transfer writes')
    assert.deepEqual(await f.state(), before, 'failed batch must roll back the full public inventory and history state')
    await f.database.db.exec('DROP TRIGGER fail_late_unit_move ON item_units')
    const saved = await f.json('/v1/item-units/move', 'POST', input)
    assert.equal(saved.movedCount, 2)
    assert.deepEqual(await f.json('/v1/item-units/move', 'POST', input), saved)
    assert.equal((await f.history()).movements.length, 2)
    assert.equal((await f.json(`/v1/item-units/${manual.id}/history`)).movements.length, 2)
    assert.equal((await f.json('/v1/transfers')).length, 2)
  } finally { await f.cleanup() }
})

test('qualified workbook fault rolls back earlier histories newly created identities metadata and stock with identical retry', { timeout: 120_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const event = f.event(1, f.a.id, '2026-11-03')
    const input = { fileName: 'Rollback.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [
      ['Tools', 'History drill', 1, 'HTTP-12', '', ''],
      ['Tools', 'Earlier new equipment', 1, 'EARLIER-12', '01/10/2026', 'Earlier metadata'],
      ['Manual', 'Rollback quantity', 2, '', '', 'Quantity'],
      ['Tools', 'Fail equipment', 1, 'FAIL-12', '', '']
    ]), movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
    const before = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE workbook_history_fault_marker;
      CREATE FUNCTION fail_late_history_import() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.serial_id = 'FAIL-12' THEN
          IF NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE item_unit_id = ${f.unit.id} AND to_project_id = ${f.b.id}) OR
             NOT EXISTS (SELECT 1 FROM item_units u JOIN item_unit_movements m ON m.item_unit_id = u.id WHERE u.serial_id = 'EARLIER-12') OR
             (SELECT count(*) FROM item_units u JOIN items i ON i.id = u.item_id JOIN item_unit_movements m ON m.item_unit_id = u.id WHERE i.name = 'Rollback quantity') <> 2 THEN RAISE EXCEPTION 'unqualified workbook fault'; END IF;
          PERFORM nextval('workbook_history_fault_marker'); RAISE EXCEPTION 'qualified workbook history failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_late_history_import BEFORE INSERT ON item_units FOR EACH ROW EXECUTE FUNCTION fail_late_history_import()`)
    assert.equal((await f.request('/v1/workbooks/import', 'POST', input)).status, 503)
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM workbook_history_fault_marker'))?.is_called, true, 'workbook fault must qualify preceding persisted history writes inside the operation')
    assert.deepEqual(await f.state(), before, 'failed import must roll back all public inventory and histories')
    await f.database.db.exec('DROP TRIGGER fail_late_history_import ON item_units')
    const saved = await f.json('/v1/workbooks/import', 'POST', input)
    assert.equal(saved.unitsAdded, 4)
    assert.equal(saved.transfersCreated, 1)
    assert.deepEqual(await f.json('/v1/workbooks/import', 'POST', input), saved)
    assert.equal((await f.history()).movements.length, 2)
    assert.equal((await f.json(`/v1/item-units?projectId=${f.b.id}`)).length, 5)
  } finally { await f.cleanup() }
})

test('qualified closeout and archive faults roll back every earlier move metadata header and project status then retry identical inputs', { timeout: 180_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'SECOND-12', movement: f.event(0, null, '2026-11-02') })
    const input = { projectId: f.a.id, handoverDate: '2026-11-03', handedOverBy: 'Legacy transport sender', receivedBy: 'Legacy transport receiver', notes: 'Qualified closeout', signatureRef: null,
      items: [{ itemUnitId: f.unit.id, action: 'Return to stock', condition: 'Good', transferProjectId: null, remarks: 'Closeout metadata' }, { itemUnitId: second.id, action: 'Transfer to another project', condition: 'Good', transferProjectId: f.b.id }],
      movement: { ...f.event(1, f.a.id, '2026-11-03'), sources: [f.unit.id, second.id].map((unitId) => ({ unitId, expectedRevision: 1, fromProjectId: f.a.id })) } }
    const before = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE closeout_fault_marker;
      CREATE FUNCTION fail_closeout_status() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${f.a.id} AND NEW.status = 'completed' THEN
          IF (SELECT count(*) FROM handover_items) <> 2 OR (SELECT count(*) FROM item_unit_movements) <> 4 OR
             NOT EXISTS (SELECT 1 FROM item_units WHERE id = ${f.unit.id} AND remarks = 'Closeout metadata' AND assigned_project_id IS NULL) OR
             NOT EXISTS (SELECT 1 FROM transfers WHERE serial_id = 'SECOND-12' AND to_project_id = ${f.b.id}) THEN RAISE EXCEPTION 'unqualified closeout fault'; END IF;
          PERFORM nextval('closeout_fault_marker'); RAISE EXCEPTION 'qualified closeout failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_closeout_status BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION fail_closeout_status()`)
    assert.equal((await f.request('/v1/handovers', 'POST', input)).status, 503)
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM closeout_fault_marker'))?.is_called, true, 'closeout fault must qualify all earlier real header metadata transfer and history writes')
    assert.deepEqual(await f.state(), before, 'closeout failure must roll back the full public state')
    await f.database.db.exec('DROP TRIGGER fail_closeout_status ON projects')
    const saved = await f.json('/v1/handovers', 'POST', input)
    assert.deepEqual(await f.json('/v1/handovers', 'POST', input), saved)
    assert.equal((await f.json('/v1/handovers')).length, 1)
    const archive = { status: 'completed', movement: { ...f.event(2, f.b.id, '2026-11-04'), sources: [{ unitId: second.id, expectedRevision: 2, fromProjectId: f.b.id }] } }
    const beforeArchive = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE archive_fault_marker;
      CREATE FUNCTION fail_archive_status() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${f.b.id} AND NEW.status = 'completed' THEN
          IF NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE item_unit_id = ${second.id} AND to_project_id IS NULL) OR
             EXISTS (SELECT 1 FROM item_units WHERE assigned_project_id = ${f.b.id}) THEN RAISE EXCEPTION 'unqualified archive fault'; END IF;
          PERFORM nextval('archive_fault_marker'); RAISE EXCEPTION 'qualified archive failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_archive_status BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION fail_archive_status()`)
    assert.equal((await f.request(`/v1/projects/${f.b.id}/status`, 'PATCH', archive)).status, 503)
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM archive_fault_marker'))?.is_called, true)
    assert.deepEqual(await f.state(), beforeArchive, 'archive failure must roll back earlier return histories and assignments')
    await f.database.db.exec('DROP TRIGGER fail_archive_status ON projects')
    const archived = await f.json(`/v1/projects/${f.b.id}/status`, 'PATCH', archive)
    assert.deepEqual(await f.json(`/v1/projects/${f.b.id}/status`, 'PATCH', archive), archived)
    assert.equal((await f.json(`/v1/item-units/${second.id}/history`)).movements.length, 3)
  } finally { await f.cleanup() }
})

test('all equipment history operations require verified HTTP identity before public state access or correction', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const h = await f.history()
    const correction = { requestId: f.event(1, null, '2026-11-01').requestId, expectedRevision: 1, movementId: h.movements[0].id,
      replacement: { ...h.movements[0], eventDate: '2026-11-01' }, reason: 'Positive authenticated correction' }
    for (const [path, method, body] of [[`${f.path}/history`, 'GET', undefined], [`/v1/projects/${f.a.id}/unit-history`, 'GET', undefined], [`${f.path}/corrections`, 'POST', correction]] as const) {
      for (const identity of ['', 'Bearer synthetic-forged-identity']) {
        const response = await f.request(path, method, body, identity)
        assert.equal(response.status, 401, 'equipment history must reject absent or forged identity')
        assert.equal(response.headers.get('Cache-Control'), 'no-store')
        assert.equal(response.headers.get('WWW-Authenticate'), 'Bearer')
      }
    }
    assert.deepEqual(await f.history(), h)
    assert.equal((await f.json(`/v1/projects/${f.a.id}/unit-history`)).length, 1)
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', correction)).status, 200, 'positive control must save a real authenticated correction')
  } finally { await f.cleanup() }
})

test('saved correction retry exposes current public history after a later movement without duplicating the audit', { timeout: 90_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const original = (await f.history()).movements[0]
    const input = { requestId: f.event(1, null, '2026-11-01').requestId, expectedRevision: 1, movementId: original.id,
      replacement: { ...original, eventDate: '2026-11-01' }, reason: 'Recovered arrival' }
    await f.json(`${f.path}/corrections`, 'POST', input)
    await f.json(f.path, 'PUT', { ...f.unitInput, assignedProjectId: f.b.id, movement: f.event(2, f.a.id, '2026-11-03') })
    const replay = await f.json(`${f.path}/corrections`, 'POST', input)
    assert.equal(replay.revision, 3, 'correction replay must expose current public history rather than stale completion state')
    assert.equal(replay.unit.assignedProjectId, f.b.id)
    assert.equal(replay.corrections.length, 1, 'saved correction retry must not append a second audit')
    assert.equal(replay.movements.length, 2)
    assert.deepEqual(replay, await f.history())
  } finally { await f.cleanup() }
})

test('missing actual event facts invalid dates duplicate same-day order and stale no-op sources are rejected without history', { timeout: 120_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const before = await f.state()
    const body = (event: ReturnType<typeof f.event>, target: number | null = f.b.id) => ({ unitIds: [f.unit.id], toProjectId: target, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: event.expectedRevision, fromProjectId: event.fromProjectId }] } })
    assert.equal((await f.request('/v1/item-units/move', 'POST', body(f.event(1, f.a.id, '2099-01-01')))).status, 400, 'future event date must be rejected')
    assert.equal((await f.request('/v1/item-units/move', 'POST', body(f.event(1, f.a.id, '2026-11-02', 1)))).status, 409, 'duplicate explicit event order on the same date must be rejected')
    assert.equal((await f.request('/v1/item-units/move', 'POST', body(f.event(0, f.a.id, '2026-11-03'), f.a.id))).status, 409, 'no-op batch must reject stale revision before skipping current destination')
    assert.equal((await f.request('/v1/item-units/move', 'POST', body(f.event(1, null, '2026-11-03'), f.a.id))).status, 409, 'no-op batch must reject stale source before skipping current destination')
    assert.equal((await f.request('/v1/item-units/move', 'POST', body(f.event(1, f.a.id, '2026-02-31')))).status, 400)
    assert.equal((await f.request('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'MISSING-DATE-12', movement: undefined })).status, 400, 'creation must not invent actual movement facts from audit date or current time')
    assert.equal((await f.request('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'STALE-CREATE-12', movement: f.event(1, null, '2026-11-02') })).status, 409, 'assigned creation must reject noninitial revision without leaving an identity')
    assert.equal((await f.request('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'WRONG-SOURCE-CREATE-12', movement: f.event(0, f.b.id, '2026-11-02') })).status, 409, 'assigned creation must reject a forged initial source')
    assert.equal((await f.request(f.path, 'DELETE')).status, 409, 'assigned unit must be returned explicitly before removal')
    assert.equal((await f.request(`/v1/projects/${f.a.id}/status`, 'PATCH', { status: 'completed' })).status, 400)
    assert.equal((await f.request('/v1/workbooks/import', 'POST', { fileName: 'Missing movement.xlsx', dataBase64: equipmentWorkbook(f.b.id, 'Equipment B', [['Tools', 'History drill', 1, 'HTTP-12', '01/10/2026', '']]) })).status, 400)
    assert.deepEqual(await f.state(), before, 'refused incomplete or conflicting movement requests must leave full public state unchanged')
    assert.equal((await f.json('/v1/item-units/move', 'POST', body(f.event(1, f.a.id, '2026-11-03'), f.a.id))).movedCount, 0)
    assert.equal((await f.history()).movements.length, 1, 'valid current-destination no-op must not fabricate a stay')
  } finally { await f.cleanup() }
})

test('edit and correction faults preserve full public state and original audit before same-input retry', { timeout: 120_000 }, async () => {
  const f = await unitStayFixture()
  try {
    const input = { ...f.unitInput, assignedProjectId: f.b.id, remarks: 'Qualified edited metadata', movement: f.event(1, f.a.id, '2026-11-03') }
    const before = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE edit_fault_marker;
      CREATE FUNCTION fail_unit_metadata() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${f.unit.id} AND NEW.remarks = 'Qualified edited metadata' THEN
          IF NOT EXISTS (SELECT 1 FROM item_unit_movements WHERE item_unit_id = NEW.id AND to_project_id = ${f.b.id}) THEN RAISE EXCEPTION 'unqualified edit fault'; END IF;
          PERFORM nextval('edit_fault_marker'); RAISE EXCEPTION 'qualified edit fault'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_unit_metadata BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION fail_unit_metadata()`)
    assert.equal((await f.request(f.path, 'PUT', input)).status, 503)
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM edit_fault_marker'))?.is_called, true)
    assert.deepEqual(await f.state(), before, 'failed edit must roll back metadata assignment history and receipt')
    await f.database.db.exec('DROP TRIGGER fail_unit_metadata ON item_units')
    const saved = await f.json(f.path, 'PUT', input)
    assert.deepEqual(await f.json(f.path, 'PUT', input), saved)
    const original = (await f.history()).movements[0]
    const correction = { requestId: f.event(2, null, '2026-11-01').requestId, expectedRevision: 2, movementId: original.id, replacement: { ...original, eventDate: '2026-11-01' }, reason: 'Qualified correction retry' }
    const beforeCorrection = await f.state()
    await f.database.db.exec(`CREATE SEQUENCE correction_fault_marker;
      CREATE FUNCTION fail_unit_revision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.id = ${f.unit.id} AND NEW.movement_revision = 3 THEN
          IF NOT EXISTS (SELECT 1 FROM item_unit_movement_corrections WHERE item_unit_id = NEW.id) THEN RAISE EXCEPTION 'unqualified correction fault'; END IF;
          PERFORM nextval('correction_fault_marker'); RAISE EXCEPTION 'qualified correction fault'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_unit_revision BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION fail_unit_revision()`)
    assert.equal((await f.request(`${f.path}/corrections`, 'POST', correction)).status, 503)
    assert.equal((await f.database.db.queryOne('SELECT is_called FROM correction_fault_marker'))?.is_called, true)
    assert.deepEqual(await f.state(), beforeCorrection, 'failed correction must leave original history and audit unchanged')
    await f.database.db.exec('DROP TRIGGER fail_unit_revision ON item_units')
    const corrected = await f.json(`${f.path}/corrections`, 'POST', correction)
    assert.equal(corrected.corrections.length, 1)
    assert.equal(corrected.originalMovements[0].eventDate, '2026-11-02')
    assert.deepEqual(await f.json(`${f.path}/corrections`, 'POST', correction), corrected)
  } finally { await f.cleanup() }
})

test('one verified responsible snapshot serves each complete account-selected operation and saved retries need no provider', { timeout: 180_000 }, async () => {
  const { createTestAccount } = await import('../support/authAccount')
  let responsibleId = ''
  let lookups = 0
  const f = await unitStayFixture(undefined, undefined, undefined, async (input, init) => {
    if (init?.method === 'GET' && new URL(String(input)).pathname === `/auth/v1/admin/users/${responsibleId}`) lookups++
    return fetch(input, init)
  })
  const responsible = await createTestAccount()
  responsibleId = responsible.id
  const person = { kind: 'account' as const, accountId: responsible.id, name: 'Caller invented responsible name' }
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'ACCOUNT-SECOND-12', movement: f.event(0, null, '2026-11-02') })
    const snapshots = async (ids: number[]) => {
      for (const id of ids) {
        const h = await f.json(`/v1/item-units/${id}/history`)
        assert.equal(h.movements.at(-1).assignedBy.name, responsible.email, 'every completed identity must snapshot the real provider account')
        assert.equal(h.movements.at(-1).entryActor, f.account.email)
      }
    }
    const once = (before: number) => assert.equal(lookups - before, 1, 'one complete equipment operation must resolve its responsible account only once')
    const batch = { unitIds: [f.unit.id, second.id], toProjectId: f.b.id, date: '2026-11-03', transferredBy: null, authorizedBy: null, notes: null,
      movement: { ...f.event(1, f.a.id, '2026-11-03'), assignedBy: person, sources: [f.unit.id, second.id].map((unitId) => ({ unitId, expectedRevision: 1, fromProjectId: f.a.id })) } }
    let before = lookups
    assert.equal((await f.json('/v1/item-units/move', 'POST', batch)).movedCount, 2)
    await snapshots(batch.unitIds); once(before)
    before = lookups
    await f.json(`/v1/projects/${f.b.id}/status`, 'PATCH', { status: 'completed', movement: { ...f.event(2, f.b.id, '2026-11-04'), assignedBy: person,
      sources: batch.unitIds.map((unitId) => ({ unitId, expectedRevision: 2, fromProjectId: f.b.id })) } })
    await snapshots(batch.unitIds); once(before)
    before = lookups
    const imported = await f.json('/v1/workbooks/import', 'POST', { fileName: 'Responsible.xlsx', dataBase64: equipmentWorkbook(f.a.id, 'Equipment A', [
      ['Tools', 'History drill', 2, 'HTTP-12', '', ''], ['', '', '', 'ACCOUNT-SECOND-12', '', ''], ['Manual', 'Account quantity', 1, '', '', '']
    ]), movement: { ...f.event(3, null, '2026-11-04', 2), assignedBy: person, sources: batch.unitIds.map((unitId) => ({ unitId, expectedRevision: 3, fromProjectId: null })) } })
    assert.equal(imported.unitsAdded, 1)
    const onA = await f.json(`/v1/item-units?projectId=${f.a.id}`)
    assert.equal(onA.length, 3)
    await snapshots(onA.map((u: { id: number }) => u.id)); once(before)
    before = lookups
    await f.json('/v1/handovers', 'POST', { projectId: f.a.id, handoverDate: '2026-11-05', handedOverBy: null, receivedBy: null, notes: null, signatureRef: null,
      items: onA.map((u: { id: number }) => ({ itemUnitId: u.id, action: 'Return to stock', condition: 'Good', transferProjectId: null })),
      movement: { ...f.event(0, f.a.id, '2026-11-05'), assignedBy: person, sources: onA.map((u: { id: number; movementRevision: number }) => ({ unitId: u.id, expectedRevision: u.movementRevision, fromProjectId: f.a.id })) } })
    await snapshots(onA.map((u: { id: number }) => u.id)); once(before)
    await f.json(`/v1/projects/${f.a.id}/status`, 'PATCH', { status: 'active' })
    await f.json(`/v1/projects/${f.b.id}/status`, 'PATCH', { status: 'active' })
    before = lookups
    const created = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'ACCOUNT-NEW-12', movement: { ...f.event(0, null, '2026-11-03'), assignedBy: person } })
    await snapshots([created.id]); once(before)
    before = lookups
    await f.json(`/v1/item-units/${created.id}`, 'PUT', { ...f.unitInput, serialId: created.serialId, assignedProjectId: f.b.id,
      movement: { ...f.event(1, f.a.id, '2026-11-04'), assignedBy: person } })
    await snapshots([created.id]); once(before)
    const h = await f.json(`/v1/item-units/${created.id}/history`)
    const correction = { requestId: f.event(2, null, '2026-11-02').requestId, expectedRevision: 2, movementId: h.movements[0].id,
      replacement: { ...h.movements[0], eventDate: '2026-11-02', assignedBy: person }, reason: 'Recovered original arrival' }
    before = lookups
    const corrected = await f.json(`/v1/item-units/${created.id}/corrections`, 'POST', correction)
    assert.equal(corrected.corrections[0].replacement.assignedBy.name, responsible.email); once(before)
    await responsible.cleanup()
    const savedState = await f.state()
    before = lookups
    assert.equal((await f.request('/v1/item-units/move', 'POST', batch)).status, 200, 'completed batch retry must retain snapshot after responsible account deletion')
    assert.equal((await f.request(`/v1/item-units/${created.id}/corrections`, 'POST', correction)).status, 200, 'completed correction retry must retain snapshot after responsible account deletion')
    assert.equal(lookups, before, 'completed retries must not look up a deleted responsible account')
    assert.deepEqual(await f.state(), savedState)
  } finally { await responsible.cleanup(); await f.cleanup() }
})

test('concurrent exact completion rechecks its receipt after two qualified provider preparations', { timeout: 120_000 }, async () => {
  for (const mode of ['normal', 'provider-failure'] as const) {
    const { createTestAccount } = await import('../support/authAccount')
    const { PostgresAdapter } = await import('../../src/main/db/postgresAdapter')
    const { randomInt } = await import('node:crypto')
    let responsibleId = '', lookups = 0
    let secondReached!: () => void, releaseSecond!: () => void
    const secondProvider = new Promise<void>((resolve) => { secondReached = resolve })
    const held = new Promise<void>((resolve) => { releaseSecond = resolve })
    const f = await unitStayFixture(undefined, undefined, undefined, async (input, init) => {
      const response = await fetch(input, init)
      if (init?.method === 'GET' && new URL(String(input)).pathname === `/auth/v1/admin/users/${responsibleId}` && ++lookups === 2) {
        secondReached(); await held
        if (mode === 'provider-failure') throw new Error('Qualified external account provider failure after concurrent completion')
      }
      return response
    })
    const responsible = await createTestAccount(); responsibleId = responsible.id
    const control = new PostgresAdapter(f.database.connectionString, { schema: f.database.schema, maxConnections: 1 })
    const gateClass = randomInt(1, 2_000_000_000), gateKey = randomInt(1, 2_000_000_000)
    let first: Promise<Response> | undefined, second: Promise<Response> | undefined
    try {
      const event = { ...f.event(1, f.a.id, '2026-11-03'), assignedBy: { kind: 'account' as const, accountId: responsible.id, name: 'Caller label' } }
      const input = { unitIds: [f.unit.id], toProjectId: f.b.id, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null,
        movement: { ...event, sources: [{ unitId: f.unit.id, expectedRevision: 1, fromProjectId: f.a.id }] } }
      await f.database.db.exec(`CREATE SEQUENCE duplicate_completion_marker;
        CREATE FUNCTION hold_duplicate_completion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
          IF NEW.request_id = '${event.requestId}' THEN PERFORM nextval('duplicate_completion_marker'); PERFORM pg_advisory_xact_lock(${gateClass},${gateKey}); END IF; RETURN NEW; END $$;
        CREATE TRIGGER hold_duplicate_completion BEFORE INSERT ON item_unit_movements FOR EACH ROW EXECUTE FUNCTION hold_duplicate_completion()`)
      await control.transaction(async (tx) => {
        await tx.query('SELECT pg_advisory_xact_lock(?, ?)', [gateClass, gateKey])
        first = f.request('/v1/item-units/move', 'POST', input)
        const deadline = Date.now() + 10_000
        while (!(await f.database.db.queryOne('SELECT is_called FROM duplicate_completion_marker'))?.is_called && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20))
        assert.equal((await f.database.db.queryOne('SELECT is_called FROM duplicate_completion_marker'))?.is_called, true, 'first actual request must reach its owned database gate')
        second = f.request('/v1/item-units/move', 'POST', input)
        let gateTimer: ReturnType<typeof setTimeout> | undefined
        try { await Promise.race([secondProvider, new Promise<never>((_, reject) => { gateTimer = setTimeout(() => reject(new Error('Second provider did not reach its owned qualification gate')), 10_000) })]) }
        finally { clearTimeout(gateTimer) }
        assert.equal(lookups, 2, 'both real provider preparations must qualify before first completion')
      })
      assert.equal((await first!).status, 200)
      releaseSecond()
      assert.equal((await second!).status, 200, mode === 'normal' ? 'concurrent exact retry must recheck the committed receipt after preparation' : 'concurrent exact retry must replay after a qualified provider failure')
      const h = await f.history()
      assert.equal(h.movements.length, 2)
      assert.equal(h.revision, 2)
      assert.equal(h.unit.assignedProjectId, f.b.id)
      assert.equal((await f.json('/v1/transfers')).length, 1)
    } finally {
      releaseSecond()
      await Promise.allSettled([first, second])
      await control.close(); await responsible.cleanup(); await f.cleanup()
    }

  }
})
