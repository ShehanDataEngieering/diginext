import { enforceKitMovement, assertNoKitHold } from './kitChecks'
import type { IncomingMessage } from 'node:http'
import { setProjectStatus } from '../main/db/repositories/projects'
import type { DatabaseAdapter } from '../main/db/adapter'
import { createItemUnit, getItemUnitById, toItemUnitWithDetails, moveUnits } from '../main/db/repositories/itemUnits'
import type { AssignedBy, ItemUnitInput, ItemUnitWithDetails, UnitAssignmentInput, UnitHistory, UnitMovement, UnitCorrection, UnitCorrectionInput, MoveUnitsInput, MoveUnitsResult, Project, ProjectStatusChangeInput } from '../shared/ipc'
import { readAssignmentInput } from './unitStayRequest'
import { unitOperation } from './unitOperation'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'
import { createUserManagement, type UserManagementConfig } from './userManagement'

export function civilToday(now: () => number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now()))
}

export function assertUnitSource(unit: Pick<ItemUnitWithDetails, 'movementRevision' | 'assignedProjectId'>, source: Pick<UnitAssignmentInput, 'expectedRevision' | 'fromProjectId'>): void {
  if (unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId) throw new RequestError('Unit changed. Refresh its history before saving.', 409)
}

export async function resolveUnitPerson(person: AssignedBy, provider?: UserManagementConfig): Promise<AssignedBy> {
  if (person.kind === 'name') return person
  if (!provider) throw new Error('Staff provider unavailable.')
  const account = await createUserManagement(provider).getUser(person.accountId)
  if (!account || account.id !== person.accountId || !account.email) throw new RequestError('Choose an existing staff account or enter a name.')
  return { kind: 'account', accountId: account.id, name: account.email }
}
function buildHistory(unit: ItemUnitWithDetails, revision: number, rows: Record<string, unknown>[], correctionRows: Record<string, unknown>[], projects: Record<string, unknown>[], today: string, earlierHistoryUnknown: boolean): UnitHistory {
  const originalMovements: UnitMovement[] = rows.map((row) => ({
    id: Number(row.id), requestId: String(row.request_id), expectedRevision: Number(row.expected_revision),
    fromProjectId: row.from_project_id === null ? null : Number(row.from_project_id),
    toProjectId: row.to_project_id === null ? null : Number(row.to_project_id),
    eventDate: row.event_date === null ? null : String(row.event_date), eventOrder: Number(row.event_order), assignedBy: row.assigned_by as AssignedBy,
    reason: String(row.reason), entryActor: row.entry_actor === null ? null : String(row.entry_actor), entryTime: row.entry_time === null ? null : new Date(String(row.entry_time)).toISOString()
  }))
  const corrections: UnitCorrection[] = correctionRows.map((row) => ({ ...(row.request_payload as UnitCorrectionInput),
    id: Number(row.id), replacement: row.replacement as UnitCorrectionInput['replacement'], entryActor: String(row.entry_actor), entryTime: new Date(String(row.entry_time)).toISOString() }))
  const movements = originalMovements.flatMap((m) => {
    const correction = corrections.filter((c) => c.movementId === m.id).at(-1)
    return correction ? correction.replacement === null ? [] : [{ ...m, ...correction.replacement }] : [m]
  }).sort(compareEvents)
  const projectName = (id: number) => String(projects.find((p) => Number(p.id) === id)?.name ?? 'Unknown project')
  const stays = movements.flatMap((arrival, index) => arrival.toProjectId === null ? [] : [{
    projectId: arrival.toProjectId, projectName: projectName(arrival.toProjectId), arrival, departure: movements[index + 1] ?? null,
    days: arrival.eventDate === null ? null : (Date.parse(movements[index + 1]?.eventDate ?? today) - Date.parse(arrival.eventDate)) / 86_400_000
  }])
  const totals: UnitHistory['totals'] = []
  for (const stay of stays) {
    let total = totals.find((t) => t.projectId === stay.projectId)
    if (!total) { total = { projectId: stay.projectId, projectName: stay.projectName, knownDays: 0, incomplete: earlierHistoryUnknown }; totals.push(total) }
    if (stay.days === null) total.incomplete = true
    else total.knownDays += stay.days
  }
  return { unit, revision, today, earlierHistoryUnknown, originalMovements, corrections, movements, stays, totals }
}
// Unit, gallery and movement rows are read in one PostgreSQL MVCC snapshot.
export const HISTORY_SELECT = `SELECT u.*, i.category AS item_category, i.name AS item_name,
  p.name AS project_name, rp.name AS retired_from_project_name,
  COALESCE((SELECT jsonb_agg(photo_ref ORDER BY sort_order, id) FROM item_unit_photos WHERE item_unit_id = u.id), '[]'::jsonb) AS photo_refs,
  COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM item_unit_movements m WHERE m.item_unit_id = u.id), '[]'::jsonb) AS movements,
  COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM item_unit_movement_corrections c WHERE c.item_unit_id = u.id), '[]'::jsonb) AS corrections,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name)) FROM projects), '[]'::jsonb) AS projects
  FROM item_units u JOIN items i ON i.id = u.item_id
  LEFT JOIN projects p ON p.id = u.assigned_project_id
  LEFT JOIN projects rp ON rp.id = u.retired_from_project_id`

export function historyFromRow(row: Record<string, unknown>, today: string): UnitHistory {
  const unit = toItemUnitWithDetails(row as unknown as Parameters<typeof toItemUnitWithDetails>[0], row.photo_refs as string[])
  return buildHistory(unit, Number(row.movement_revision), row.movements as Record<string, unknown>[], row.corrections as Record<string, unknown>[], row.projects as Record<string, unknown>[], today, row.history_incomplete === true)
}
export async function getUnitHistory(db: DatabaseAdapter, id: number, now: () => number): Promise<UnitHistory> {
  const row = await db.queryOne(`${HISTORY_SELECT} WHERE u.id = ?`, [id])
  if (!row) throw new RequestError('Item unit not found.', 404)
  return historyFromRow(row, civilToday(now))
}

/** Creation, assignment and history share the caller's one PostgreSQL transaction. */
export async function createUnitWithHistory(db: DatabaseAdapter, input: ItemUnitInput, actor: string, provider?: UserManagementConfig, now: () => number = Date.now): Promise<ItemUnitWithDetails> {
  if (input.assignedProjectId === null || input.status === 'Retired-Damaged') return createItemUnit(db, input)
  const event = input.movement
  if (!event) throw new RequestError('An assigned unit requires its actual event date, event order and Assigned By.')
  return unitOperation(db, 'units.create', event.requestId, input, async (tx, person) => {
    const created = await createItemUnit(tx, { ...input, assignedProjectId: null, status: 'Available' })
    await appendUnitMovement(tx, created.id, input.assignedProjectId, event, actor, person, now)
    await tx.query("UPDATE item_units SET assigned_project_id = ?, status = 'In Use' WHERE id = ?", [input.assignedProjectId, created.id])
    const unit = await getItemUnitById(tx, created.id)
    if (!unit) throw new RequestError('Item unit not found.', 404)
    return unit
  }, { prepare: () => resolveUnitPerson(event.assignedBy, provider) })
}

/** Append while holding the unit row in the surrounding operation transaction.
 * The caller performs its existing assignment/metadata action before committing.
 */
export async function appendUnitMovement(tx: DatabaseAdapter, id: number, toProjectId: number | null, event: UnitAssignmentInput | undefined, actor: string, person: AssignedBy | undefined, now: () => number = Date.now, initial = false): Promise<void> {
  if (!event) throw new RequestError('A movement requires actual event date, event order and Assigned By.')
  if (!person) throw new Error('A verified responsible-person snapshot is required.')
  event = readAssignmentInput(event)
  await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
  const history = await getUnitHistory(tx, id, now)
  if (history.unit.removedFromInventory) throw new RequestError('This unit has been removed from inventory.', 409)
  const source = initial ? null : history.unit.assignedProjectId
  if (initial && (history.revision !== 0 || history.originalMovements.length !== 0 || history.unit.assignedProjectId !== toProjectId)) throw new RequestError('Initial unit assignment has changed.', 409)
  if (event.expectedRevision !== history.revision || event.fromProjectId !== source) throw new RequestError('Unit changed. Refresh its history before saving.', 409)
  if (toProjectId === event.fromProjectId) throw new RequestError('Choose a different destination project.')
  if (toProjectId !== null && !await tx.queryOne("SELECT id FROM projects WHERE id = ? AND status = 'active' FOR SHARE", [toProjectId])) throw new RequestError('Choose an active project.')
  const last = history.movements.at(-1)
  if (last && last.eventDate !== null && (event.eventDate < last.eventDate || event.eventDate === last.eventDate && event.eventOrder <= last.eventOrder)) throw new RequestError('Conflicting history: save an audited correction before this move.', 409)
  if (event.eventDate > history.today) throw new RequestError('Event date cannot be in the future.')
  await enforceKitMovement(tx, history.unit, toProjectId, { ...event, assignedBy: person }, actor)
  await tx.query(`INSERT INTO item_unit_movements
    (item_unit_id, request_id, request_payload, expected_revision, from_project_id, to_project_id, event_date, event_order, assigned_by, reason, entry_actor)
    VALUES (?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?::jsonb, ?, ?)`,
  [id, event.requestId, JSON.stringify(event), event.expectedRevision, event.fromProjectId, toProjectId, event.eventDate, event.eventOrder, JSON.stringify(person), event.reason, actor])
  await tx.query('UPDATE item_units SET movement_revision = movement_revision + 1 WHERE id = ?', [id])
}

export async function moveUnitsWithHistory(db: DatabaseAdapter, input: MoveUnitsInput, actor: string, provider?: UserManagementConfig, now: () => number = Date.now): Promise<MoveUnitsResult> {
  const batch = input.movement
  if (!batch || new Set(input.unitIds).size !== input.unitIds.length || batch.sources.length !== input.unitIds.length ||
      !input.unitIds.every((id) => batch.sources.some((s) => s.unitId === id)) || input.date !== batch.eventDate) throw new RequestError('Supply actual movement details and current source assignments for every selected unit.')
  return unitOperation(db, 'units.move', batch.requestId, input, async (tx, person) => {
    const ids = [...input.unitIds].sort((a, b) => a - b)
    if (ids.length) await tx.query(`SELECT id FROM item_units WHERE id IN (${ids.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`, ids)
    for (const id of ids) {
      const unit = await getItemUnitById(tx, id)
      if (!unit || unit.removedFromInventory) throw new RequestError('Item unit not found.', 404)
      const source = batch.sources.find((s) => s.unitId === id)!
      if (unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId) throw new RequestError('Unit changed. Refresh its history before saving.', 409)
      if (unit.status === 'Retired-Damaged' || unit.assignedProjectId === input.toProjectId) continue
      await appendUnitMovement(tx, id, input.toProjectId, { ...batch, ...source }, actor, person, now)
    }
    return moveUnits(tx, input)
  }, { prepare: () => resolveUnitPerson(batch.assignedBy, provider) })
}

export async function changeProjectStatusWithHistory(db: DatabaseAdapter, id: number, input: ProjectStatusChangeInput, actor: string, provider?: UserManagementConfig, now: () => number = Date.now): Promise<Project> {
  const execute = async (tx: DatabaseAdapter, person?: AssignedBy) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':unit-assignment-writes'])
    if (input.status === 'completed') {
      const { rows } = await tx.query("SELECT id FROM item_units WHERE assigned_project_id = ? AND status <> 'Retired-Damaged' ORDER BY id FOR UPDATE", [id])
      const batch = input.movement
      if (rows.length && !batch) throw new RequestError('Supply actual return event details for the project equipment.')
      if (batch && batch.sources.length !== rows.length) throw new RequestError('Project units changed. Refresh before archiving.', 409)
      for (const row of rows) {
        if (!batch || !person) throw new RequestError('Supply actual return event details for the project equipment.')
        const source = batch.sources.find((s) => s.unitId === Number(row.id))
        if (!source || source.fromProjectId !== id) throw new RequestError('Project units changed. Refresh before archiving.', 409)
        await appendUnitMovement(tx, Number(row.id), null, { ...batch, ...source }, actor, person, now)
      }
    }
    return setProjectStatus(tx, id, input.status, input.movement?.eventDate)
  }
  return input.movement ? unitOperation(db, `projects.status:${id}`, input.movement.requestId, input, execute,
    { prepare: () => resolveUnitPerson(input.movement!.assignedBy, provider) }) : db.transaction(execute)
}

function compareEvents(a: Pick<UnitMovement, 'eventDate' | 'eventOrder'>, b: Pick<UnitMovement, 'eventDate' | 'eventOrder'>): number {
  return (a.eventDate ?? '').localeCompare(b.eventDate ?? '') || a.eventOrder - b.eventOrder
}

async function correctUnit(db: DatabaseAdapter, id: number, input: UnitCorrectionInput, actor: string, provider: UserManagementConfig | undefined, now: () => number): Promise<UnitHistory> {
  return unitOperation(db, `units.correct:${id}`, input.requestId, input, async (tx, person) => {
    await tx.query('SELECT id FROM item_units WHERE id = ? FOR UPDATE', [id])
    const history = await getUnitHistory(tx, id, now)
    if (history.revision !== input.expectedRevision) throw new RequestError('Unit changed. Refresh its history before saving.', 409)
    if (!history.movements.some((m) => m.id === input.movementId)) throw new RequestError('Choose an existing effective movement to correct.')
    let replacement = input.replacement
    if (replacement) {
      for (const projectId of [replacement.fromProjectId, replacement.toProjectId]) {
        if (projectId !== null && !await tx.queryOne('SELECT id FROM projects WHERE id = ? FOR SHARE', [projectId])) throw new RequestError('Correction must reference an existing project.')
      }
      if (!person) throw new Error('A verified correction responsible-person snapshot is required.')
      replacement = { ...replacement, assignedBy: person }
    }
    const movements = history.movements.flatMap((m) => m.id !== input.movementId ? [m] : replacement === null ? [] : [{ ...m, ...replacement }]).sort(compareEvents)
    let source: number | null = null
    for (let index = 0; index < movements.length; index++) {
      const m = movements[index]
      if (m.fromProjectId !== source || m.fromProjectId === m.toProjectId || m.eventDate === null && index !== 0 ||
          index > 0 && compareEvents(movements[index - 1], m) >= 0 || m.eventDate !== null && m.eventDate > history.today) throw new RequestError('Correction would leave conflicting history. Correct the explicit event details first.', 409)
      source = m.toProjectId
    }
    if (history.unit.removedFromInventory && source !== null) throw new RequestError('A correction cannot reassign removed inventory.', 409)
    await tx.query(`INSERT INTO item_unit_movement_corrections (item_unit_id, movement_id, request_id, request_payload, replacement, reason, entry_actor)
      VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?)`, [id, input.movementId, input.requestId, JSON.stringify(input), JSON.stringify(replacement), input.reason, actor])
    if (source !== history.unit.assignedProjectId) {
      if (source !== null) await assertNoKitHold(tx, id)
      const valuable = await tx.queryOne('SELECT is_valuable FROM item_units WHERE id = ?', [id])
      if (valuable?.is_valuable === true) throw new RequestError('Record the actual valuable-kit movement with its condition check before changing its current assignment by correction.', 409)
    }

    const status = source === null && history.unit.status === 'Retired-Damaged' ? 'Retired-Damaged' : source === null ? 'Available' : 'In Use'
    await tx.query('UPDATE item_units SET assigned_project_id = ?, status = ?, movement_revision = movement_revision + 1 WHERE id = ?', [source, status, id])
    return getUnitHistory(tx, id, now)
  }, { prepare: async () => input.replacement ? resolveUnitPerson(input.replacement.assignedBy, provider) : null,
    replay: (tx) => getUnitHistory(tx, id, now) })
}

export function resolveUnitStayOperation(request: IncomingMessage, now: () => number = Date.now, provider?: UserManagementConfig): ServiceOperation | null {
  const path = request.url?.split('?')[0] ?? '/'
  const unit = /^\/v1\/item-units\/([1-9]\d*)\/history$/.exec(path)
  if (request.method === 'GET' && unit) {
    const id = readQueryId(unit[1])
    return { kind: 'units.history', successStatus: 200, execute: (db) => getUnitHistory(db, id, now) }
  }
  const correction = /^\/v1\/item-units\/([1-9]\d*)\/corrections$/.exec(path)
  if (request.method === 'POST' && correction) return { kind: 'units.correct', successStatus: 200, execute: async (db, actor) => {
    const input = await readJson(request) as UnitCorrectionInput
    if (!input || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) ||
        !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || !Number.isSafeInteger(input.movementId) || input.movementId < 1 ||
        typeof input.reason !== 'string' || !input.reason.trim()) throw new RequestError('A correction requires current revision, original movement and audit reason.')
    let replacement: UnitCorrectionInput['replacement'] = null
    if (input.replacement !== null) {
      const to = input.replacement?.toProjectId
      if (!(to === null || Number.isSafeInteger(to) && to > 0)) throw new RequestError('Choose a valid correction destination.')
      const { requestId: _request, expectedRevision: _revision, ...event } = readAssignmentInput({ ...input.replacement, requestId: input.requestId, expectedRevision: input.expectedRevision })
      replacement = { ...event, toProjectId: to }
    }
    return correctUnit(db, readQueryId(correction[1]), { requestId: input.requestId, expectedRevision: input.expectedRevision, movementId: input.movementId, reason: input.reason.trim(), replacement }, actor, provider, now)
  } }
  const project = /^\/v1\/projects\/([1-9]\d*)\/unit-history$/.exec(path)
  if (request.method === 'GET' && project) {
    const id = readQueryId(project[1])
    return { kind: 'units.byProject', successStatus: 200, execute: async (db) => {
      const { rows } = await db.query(`${HISTORY_SELECT} WHERE EXISTS
        (SELECT 1 FROM item_unit_movements m WHERE m.item_unit_id = u.id AND (m.from_project_id = ? OR m.to_project_id = ?)) OR EXISTS
        (SELECT 1 FROM item_unit_movement_corrections c WHERE c.item_unit_id = u.id AND (c.replacement->>'fromProjectId' = ?::text OR c.replacement->>'toProjectId' = ?::text)) ORDER BY u.id`, [id, id, String(id), String(id)])
      const today = civilToday(now)
      return rows.map((row) => historyFromRow(row, today)).filter((h) => h.stays.some((s) => s.projectId === id))
    } }
  }
  return null
}
