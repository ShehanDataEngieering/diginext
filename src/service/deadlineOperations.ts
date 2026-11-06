import { lockKitCapabilities, verifyActiveKitActor } from './kitAuthority'
import type { UserManagementConfig } from './userManagement'
import type { IncomingMessage } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { VerifiedPrincipal } from '../main/auth/verifySession'
import type { DeadlineHistory, DeadlineInput, DeadlineRecord } from '../shared/ipc'
import type { ServiceOperation } from './operation'
import { readJson, readQueryId, RequestError } from './request'
import { canMaintainReminders, requireReminderMaintainer, type ReminderAuthorityConfig } from './reminderAuthority'

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}
function readInput(body: unknown): DeadlineInput {
  const v = body as DeadlineInput, f = v?.facts
  if (!v || typeof v.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(v.requestId) || !Number.isSafeInteger(v.expectedRevision) || v.expectedRevision < 0 ||
      !['record','complete','correct'].includes(v.action) || !f || !['insurance','inspection'].includes(f.kind) || !validDate(f.deadline) || (v.completionDate !== null && !validDate(v.completionDate)) || typeof v.reason !== 'string' || v.reason.length > 10000) throw new RequestError('Enter valid record details and dates.')
  if (f.kind === 'insurance' && (typeof f.company !== 'string' || !f.company.trim() || f.company.length > 500 || typeof f.policyNumber !== 'string' || !f.policyNumber.trim() || f.policyNumber.length > 500 ||
      !validDate(f.startDate) || f.startDate > f.deadline || f.currency !== 'SEK' || typeof f.premium !== 'string' || !/^\d{1,16}(\.\d{1,2})?$/.test(f.premium))) throw new RequestError('Enter company, policy number, valid coverage dates and a SEK premium with at most two decimal places.')
  return { requestId: v.requestId, expectedRevision: v.expectedRevision, action: v.action, facts: f.kind === 'inspection' ? { kind: f.kind, deadline: f.deadline } : { kind: f.kind, company: f.company.trim(), policyNumber: f.policyNumber.trim(), startDate: f.startDate, deadline: f.deadline, premium: f.premium, currency: f.currency }, completionDate: v.completionDate, reason: v.reason.trim() }
}
async function history(db: DatabaseAdapter, id: number, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined, now: () => number): Promise<DeadlineHistory> {
  if (!await db.queryOne('SELECT id FROM vehicles WHERE id = ?', [id])) throw new RequestError('Vehicle not found.', 404)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now())
  const rows = (await db.query('SELECT *, completion_date::text AS completed FROM vehicle_deadline_records WHERE vehicle_id = ? ORDER BY revision', [id])).rows
  const records = (kind: string): DeadlineRecord[] => rows.filter(r => r.kind === kind).map(r => ({ revision: Number(r.revision), facts: r.facts as DeadlineRecord['facts'], action: r.action as DeadlineRecord['action'], completionDate: r.completed === null ? null : String(r.completed), reason: String(r.reason), entryActor: String(r.entry_actor), actorIssuer: String(r.actor_issuer), actorSubject: String(r.actor_subject), entryTime: new Date(String(r.entry_time)).toISOString() }))
  const insurance = records('insurance'), ins = insurance.at(-1), inspection = records('inspection'), inspect = inspection.at(-1)
  return { vehicleId: id, canMaintain: await canMaintainReminders(db, config, principal), today,
    insurance: { records: insurance, daysRemaining: ins ? (Date.parse(ins.facts.deadline) - Date.parse(today)) / 86400000 : null, status: !ins ? 'not-recorded' : ins.facts.kind === 'insurance' && ins.facts.startDate > today ? 'not-started' : ins.facts.deadline < today ? 'expired' : 'active' },
    inspection: { records: inspection, daysRemaining: inspect ? (Date.parse(inspect.facts.deadline) - Date.parse(today)) / 86400000 : null, status: !inspect ? 'not-recorded' : inspect.facts.deadline < today ? 'overdue' : 'due' } }
}
export function resolveDeadlineOperation(request: IncomingMessage, config?: ReminderAuthorityConfig, now: () => number = Date.now, accounts?: UserManagementConfig): ServiceOperation | null {
  const match = /^\/v1\/vehicles\/([1-9]\d*)\/deadlines$/.exec(request.url?.split('?')[0] ?? '')
  if (!match || !['GET','POST'].includes(request.method ?? '')) return null
  const id = readQueryId(match[1])
  return { kind: 'deadlines', successStatus: request.method === 'POST' ? 201 : 200, execute: async (db, actor, principal) => {
    if (request.method === 'GET') return history(db, id, config, principal, now)
    principal = await verifyActiveKitActor(db, principal, accounts)
    const input = readInput(await readJson(request))
    return db.transaction(async tx => {
      await lockKitCapabilities(tx)
      await tx.query('SELECT id FROM reminder_authority_guard WHERE id = 1 FOR UPDATE')
      await requireReminderMaintainer(tx, config, principal)
      if (!await tx.queryOne('SELECT id FROM vehicles WHERE id = ? FOR UPDATE', [id])) throw new RequestError('Vehicle not found.', 404)
      const prior = await tx.queryOne('SELECT request_payload FROM vehicle_deadline_records WHERE vehicle_id = ? AND request_id = ?', [id, input.requestId])
      if (prior) {
        if (!isDeepStrictEqual(prior.request_payload, input)) throw new RequestError('Request ID already used with different record details.', 409)
        return history(tx, id, config, principal, now)
      }
      const h = await history(tx, id, config, principal, now), current = h[input.facts.kind].records.at(-1)
      if ((current?.revision ?? 0) !== input.expectedRevision) throw new RequestError('Record changed. Cancel and refresh before saving again.', 409)
      if ((input.action === 'record') !== !current) throw new RequestError('Use renewal/completion or a reasoned correction for an existing record.')
      if (input.action === 'correct' && !input.reason) throw new RequestError('Enter a correction reason.')
      if (input.action === 'record' && input.completionDate !== null) throw new RequestError('Use completion to record an actual renewal or inspection.')
      if (input.action === 'complete' && (!input.completionDate || input.completionDate > h.today || input.facts.deadline <= input.completionDate || input.facts.deadline === current?.facts.deadline)) throw new RequestError('Record completion date and a new expiry or official deadline together.')
      if (input.action === 'correct' && ((input.completionDate === null) !== (current?.completionDate === null) || (input.completionDate && (input.completionDate > h.today || input.facts.deadline <= input.completionDate)))) throw new RequestError('Preserve completion and replacement deadline together in a correction.')
      await tx.query(`INSERT INTO vehicle_deadline_records (vehicle_id, kind, revision, request_id, request_payload, facts, completion_date, action, reason, entry_actor, actor_issuer, actor_subject)
        VALUES (?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::date, ?, ?, ?, ?, ?)`, [id, input.facts.kind, input.expectedRevision + 1, input.requestId, JSON.stringify(input), JSON.stringify(input.facts), input.completionDate, input.action, input.reason, actor, principal!.issuer, principal!.subject])
      return history(tx, id, config, principal, now)
    })
  } }
}
