import { isDeepStrictEqual } from 'node:util'
import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { Vehicle, VehicleHistory, VehicleMovement, VehicleMoveInput, VehicleStay, VehicleCorrection, VehicleCorrectionInput } from '../shared/ipc'
import { getVehicle, toVehicle } from '../main/db/repositories/vehicles'
import { readJson, readQueryId, RequestError } from './request'
import type { PhotoStorageConfig } from './photoStore'
import type { ServiceOperation } from './operation'

function today(now: () => number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now()))
}

function readMove(body: unknown): VehicleMoveInput {
  const input = body as VehicleMoveInput
  if (!input || typeof input !== 'object' || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) ||
      !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
      ![input.fromProjectId, input.toProjectId].every((id) => id === null || Number.isSafeInteger(id) && id > 0) ||
      (input.eventDate !== null && (typeof input.eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate) ||
      !Number.isFinite(Date.parse(input.eventDate)) || new Date(input.eventDate).toISOString().slice(0, 10) !== input.eventDate)) ||
      !Number.isSafeInteger(input.eventOrder) || input.eventOrder < 1 || typeof input.odometerKm !== 'string' ||
      !/^\d+(\.\d+)?$/.test(input.odometerKm) || input.odometerKm.length > 100 ||
      !input.assignedBy || !['name', 'account'].includes(input.assignedBy.kind) || typeof input.assignedBy.name !== 'string' || !input.assignedBy.name.trim() ||
      (input.assignedBy.kind === 'account' && (typeof input.assignedBy.accountId !== 'string' || !/^[a-f0-9-]{36}$/.test(input.assignedBy.accountId))) ||
      typeof input.reason !== 'string') throw new RequestError('Enter actual event date, positive event order, displayed kilometres and Assigned By.')
  return { requestId: input.requestId, expectedRevision: input.expectedRevision, fromProjectId: input.fromProjectId,
    toProjectId: input.toProjectId, eventDate: input.eventDate, eventOrder: input.eventOrder, odometerKm: input.odometerKm,
    assignedBy: input.assignedBy.kind === 'account' ? { kind: 'account', accountId: input.assignedBy.accountId, name: input.assignedBy.name.trim() } : { kind: 'name', name: input.assignedBy.name.trim() }, reason: input.reason.trim() }
}

function movement(row: Record<string, unknown>): VehicleMovement {
  return { ...(row.request_payload as VehicleMoveInput), id: Number(row.id),
    assignedBy: row.assigned_by as VehicleMoveInput['assignedBy'], entryActor: String(row.entry_actor),
    entryTime: new Date(String(row.entry_time)).toISOString() }
}

export async function vehicleHistory(db: DatabaseAdapter, id: number, now: () => number): Promise<VehicleHistory> {
  const vehicle = await getVehicle(db, id)
  if (!vehicle) throw new RequestError('Vehicle not found.', 404)
  const revision = await db.queryOne('SELECT movement_revision FROM vehicles WHERE id = ?', [id])
  const { rows } = await db.query('SELECT * FROM vehicle_movements WHERE vehicle_id = ? ORDER BY id', [id])
  const correctionRows = (await db.query('SELECT * FROM vehicle_movement_corrections WHERE vehicle_id = ? ORDER BY id', [id])).rows
  const projects = (await db.query('SELECT id, name FROM projects')).rows
  return buildVehicleHistory(vehicle, Number(revision!.movement_revision), rows, correctionRows, projects, today(now))
}

function buildVehicleHistory(vehicle: Vehicle, revision: number, rows: Record<string, unknown>[], correctionRows: Record<string, unknown>[], projects: Record<string, unknown>[], civilToday: string): VehicleHistory {
  const originalMovements = rows.map(movement)
  const corrections: VehicleCorrection[] = correctionRows.map((r) => ({
    ...(r.request_payload as VehicleCorrectionInput), replacement: r.replacement as VehicleCorrectionInput['replacement'], id: Number(r.id), entryActor: String(r.entry_actor), entryTime: new Date(String(r.entry_time)).toISOString()
  }))
  const movements = originalMovements.flatMap((m) => {
    const correction = corrections.filter((c) => c.movementId === m.id).at(-1)
    return correction ? correction.replacement === null ? [] : [{ ...m, ...correction.replacement }] : [m]
  }).sort(compareEvents)
  const projectName = (projectId: number) => String(projects.find((p) => Number(p.id) === projectId)?.name ?? 'Unknown project')
  const stays: VehicleStay[] = movements.flatMap((arrival, index) => arrival.toProjectId === null ? [] : [{
    projectId: arrival.toProjectId, projectName: projectName(arrival.toProjectId), arrival, departure: movements[index + 1] ?? null,
    days: arrival.eventDate === null ? null : (Date.parse(movements[index + 1]?.eventDate ?? civilToday) - Date.parse(arrival.eventDate)) / 86_400_000
  }])
  const totals: VehicleHistory['totals'] = []
  for (const stay of stays) {
    let total = totals.find((t) => t.projectId === stay.projectId)
    if (!total) { total = { projectId: stay.projectId, projectName: stay.projectName, knownDays: 0, incomplete: false }; totals.push(total) }
    if (stay.days === null) total.incomplete = true
    else total.knownDays += stay.days
  }
  const currentProjectId = movements.at(-1)?.toProjectId ?? null
  return { vehicle, revision, today: civilToday, currentProjectId,
    currentProjectName: currentProjectId === null ? null : projectName(currentProjectId), originalMovements, corrections, movements, stays, totals }
}

async function saveMove(db: DatabaseAdapter, id: number, input: VehicleMoveInput, actor: string, now: () => number, responsible?: VehicleMoveInput['assignedBy']): Promise<VehicleHistory> {
  return db.transaction(async (tx) => {
    if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
    const prior = await tx.queryOne('SELECT request_payload FROM vehicle_movements WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
    if (prior) {
      if (!isDeepStrictEqual(prior.request_payload, input)) throw new RequestError('Request ID already used with different movement details.', 409)
      return vehicleHistory(tx, id, now)
    }
    const history = await vehicleHistory(tx, id, now)
    if (input.expectedRevision !== history.revision || input.fromProjectId !== history.currentProjectId) throw new RequestError('Vehicle changed. Refresh its history before saving.', 409)
    if (input.toProjectId === input.fromProjectId) throw new RequestError('Choose a different destination project.')
    if (input.toProjectId !== null && !await tx.queryOne("SELECT id FROM projects WHERE id = ? AND status = 'active' FOR SHARE", [input.toProjectId])) throw new RequestError('Choose an active project.')
    if (input.eventDate === null && (history.originalMovements.length > 0 || !input.reason || input.fromProjectId !== null || input.toProjectId === null)) throw new RequestError('Unknown dates are only for an initial legacy assignment with an audit reason.', 409)
    const last = history.movements.at(-1)
    if (last && last.eventDate !== null && (input.eventDate! < last.eventDate! || input.eventDate === last.eventDate && input.eventOrder <= last.eventOrder)) throw new RequestError('Conflicting history: save an audited correction before this move.', 409)
    if (input.eventDate! > history.today) throw new RequestError('Event date cannot be in the future.')
    if (last && lowerReading(input.odometerKm, last.odometerKm) && !input.reason) throw new RequestError('A lower odometer reading requires a reason.')
    await tx.query(`INSERT INTO vehicle_movements (vehicle_id, request_id, request_payload, from_project_id, to_project_id, event_date, event_order, odometer_km, assigned_by, reason, entry_actor)
      VALUES (?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?::jsonb, ?, ?)`, [id, input.requestId, JSON.stringify(input), input.fromProjectId, input.toProjectId, input.eventDate, input.eventOrder, input.odometerKm, JSON.stringify(responsible ?? input.assignedBy), input.reason, actor])
    await tx.query('UPDATE vehicles SET movement_revision = movement_revision + 1 WHERE id = ?', [id])
    return vehicleHistory(tx, id, now)
  })
}

function compareEvents(a: VehicleMoveInput, b: VehicleMoveInput): number {
  return (a.eventDate ?? '').localeCompare(b.eventDate ?? '') || a.eventOrder - b.eventOrder
}

function lowerReading(a: string, b: string): boolean {
  const [ai, af = ''] = a.split('.')
  const [bi, bf = ''] = b.split('.')
  const precision = Math.max(af.length, bf.length)
  return BigInt(ai + af.padEnd(precision, '0')) < BigInt(bi + bf.padEnd(precision, '0'))
}

function validateTimeline(moves: VehicleMovement[], civilToday: string): void {
  let source: number | null = null
  for (let index = 0; index < moves.length; index++) {
    const m = moves[index]
    const previous = moves[index - 1]
    if (m.fromProjectId !== source || m.fromProjectId === m.toProjectId ||
        m.eventDate === null && (index !== 0 || !m.reason || m.toProjectId === null) ||
        previous && compareEvents(previous, m) >= 0 || m.eventDate !== null && m.eventDate > civilToday) {
      throw new RequestError('Correction would leave conflicting history. Correct the explicit event details first.', 409)
    }
    if (previous && lowerReading(m.odometerKm, previous.odometerKm) && !m.reason) throw new RequestError('A lower odometer reading requires a reason.')
    source = m.toProjectId
  }
}

async function saveCorrection(db: DatabaseAdapter, id: number, input: VehicleCorrectionInput, actor: string, now: () => number, replacement = input.replacement): Promise<VehicleHistory> {
  return db.transaction(async (tx) => {
    if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
    const prior = await tx.queryOne('SELECT request_payload FROM vehicle_movement_corrections WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
    if (prior) {
      if (!isDeepStrictEqual(prior.request_payload, input)) throw new RequestError('Request ID already used with different correction details.', 409)
      return vehicleHistory(tx, id, now)
    }
    const history = await vehicleHistory(tx, id, now)
    if (input.expectedRevision !== history.revision) throw new RequestError('Vehicle changed. Refresh its history before saving.', 409)
    const original = history.movements.find((m) => m.id === input.movementId)
    if (!original) throw new RequestError('Choose an existing effective movement to correct.')
    if (replacement) {
      for (const projectId of [replacement.fromProjectId, replacement.toProjectId]) {
        if (projectId !== null && !await tx.queryOne('SELECT id FROM projects WHERE id = ? FOR SHARE', [projectId])) throw new RequestError('Correction must reference an existing project.')
      }
    }
    const changed = history.movements.flatMap((m) => m.id !== input.movementId ? [m] : replacement === null ? [] : [{ ...m, ...replacement }]).sort(compareEvents)
    validateTimeline(changed, history.today)
    await tx.query(`INSERT INTO vehicle_movement_corrections (vehicle_id, movement_id, request_id, request_payload, replacement, reason, entry_actor)
      VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?)`, [id, input.movementId, input.requestId, JSON.stringify(input), JSON.stringify(replacement), input.reason, actor])
    await tx.query('UPDATE vehicles SET movement_revision = movement_revision + 1 WHERE id = ?', [id])
    return vehicleHistory(tx, id, now)
  })
}

async function responsiblePerson(person: VehicleMoveInput['assignedBy'], provider?: PhotoStorageConfig): Promise<VehicleMoveInput['assignedBy']> {
  if (person.kind === 'name') return person
  if (!provider) throw new Error('Staff provider unavailable.')
  const response = await fetch(`${provider.url}/auth/v1/admin/users/${person.accountId}`, {
    headers: { apikey: provider.key, Authorization: `Bearer ${provider.key}` }, signal: AbortSignal.timeout(10_000)
  })
  if ([404, 422].includes(response.status)) throw new RequestError('Choose an existing staff account or enter a name.')
  if (!response.ok) throw new Error('Staff provider unavailable.')
  const user = await response.json() as { id?: string; email?: string }
  if (user.id !== person.accountId || !user.email) throw new RequestError('Choose an existing staff account or enter a name.')
  return { kind: 'account', accountId: person.accountId, name: user.email }
}

export async function resolveVehicleStayOperation(request: IncomingMessage, provider?: PhotoStorageConfig, now: () => number = Date.now): Promise<ServiceOperation | null> {
  const path = request.url?.split('?')[0] ?? '/'
  const detail = /^\/v1\/vehicles\/([1-9]\d*)\/(history|movements|corrections)$/.exec(path)
  if (detail) {
    const id = readQueryId(detail[1])
    if (request.method === 'GET' && detail[2] === 'history') return { kind: 'vehicles.history', successStatus: 200,
      execute: (db) => db.transaction(async (tx) => { await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR SHARE', [id]); return vehicleHistory(tx, id, now) }) }
    if (request.method === 'POST' && detail[2] === 'corrections') {
      const body = await readJson(request) as VehicleCorrectionInput
      if (!body || typeof body !== 'object' || typeof body.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(body.requestId) ||
          !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0 || !Number.isSafeInteger(body.movementId) || body.movementId < 1 ||
          typeof body.reason !== 'string' || !body.reason.trim()) throw new RequestError('A correction requires its original movement, current revision and an audit reason.')
      let replacement: VehicleCorrectionInput['replacement'] = null
      if (body.replacement !== null) {
        const { requestId: _request, expectedRevision: _revision, ...event } = readMove({ ...body.replacement, requestId: body.requestId, expectedRevision: body.expectedRevision })
        replacement = event
      }
      const input = { requestId: body.requestId, expectedRevision: body.expectedRevision, movementId: body.movementId, replacement, reason: body.reason.trim() }
      return { kind: 'vehicles.correct', successStatus: 200, execute: async (db, actor) => {
        const prior = await db.queryOne('SELECT id FROM vehicle_movement_corrections WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
        const replacement = input.replacement && !prior ? { ...input.replacement, assignedBy: await responsiblePerson(input.replacement.assignedBy, provider) } : input.replacement
        return saveCorrection(db, id, input, actor, now, replacement)
      } }
    }
    if (request.method === 'POST' && detail[2] === 'movements') {
      const input = readMove(await readJson(request))
      return { kind: 'vehicles.move', successStatus: 200, execute: async (db, actor) => {
        const prior = await db.queryOne('SELECT id FROM vehicle_movements WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
        return saveMove(db, id, input, actor, now, prior ? undefined : await responsiblePerson(input.assignedBy, provider))
      } }
    }
  }
  const project = /^\/v1\/projects\/([1-9]\d*)\/vehicles$/.exec(path)
  if (request.method === 'GET' && project) {
    const id = readQueryId(project[1])
    return { kind: 'vehicles.byProject', successStatus: 200, execute: async (db) => {
      // One statement gives all related records the same MVCC snapshot without
      // taking movement locks. The indexed vehicle_id lookups stay in PostgreSQL.
      const { rows } = await db.query(`SELECT v.*,
        COALESCE(m.records, '[]'::jsonb) AS movement_rows,
        COALESCE(c.records, '[]'::jsonb) AS correction_rows, p.records AS project_rows
        FROM vehicles v
        CROSS JOIN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'::jsonb) AS records FROM projects) p
        LEFT JOIN LATERAL (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) AS records
          FROM vehicle_movements m WHERE m.vehicle_id = v.id) m ON true
        LEFT JOIN LATERAL (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) AS records
          FROM vehicle_movement_corrections c WHERE c.vehicle_id = v.id) c ON true
        WHERE EXISTS (SELECT 1 FROM vehicle_movements linked WHERE linked.vehicle_id = v.id
          AND (linked.to_project_id = ? OR linked.from_project_id = ?))
        OR EXISTS (SELECT 1 FROM vehicle_movement_corrections linked WHERE linked.vehicle_id = v.id
          AND (linked.replacement->>'toProjectId' = ?::text OR linked.replacement->>'fromProjectId' = ?::text))
        ORDER BY v.id`, [id, id, String(id), String(id)])
      const civilToday = today(now)
      return rows.map((row) => buildVehicleHistory(toVehicle(row), Number(row.movement_revision),
        row.movement_rows as Record<string, unknown>[], row.correction_rows as Record<string, unknown>[], row.project_rows as Record<string, unknown>[], civilToday))
        .filter((history) => history.stays.some((stay) => stay.projectId === id))
    } }
  }
  return null
}
