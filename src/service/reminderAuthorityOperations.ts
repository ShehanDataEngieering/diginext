import { lockKitCapabilities, verifyActiveKitActor } from './kitAuthority'
import type { IncomingMessage } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { VerifiedPrincipal } from '../main/auth/verifySession'
import type { ReminderAuthorityState, ReminderDesignationInput } from '../shared/ipc'
import { isReminderOwner, canMaintainReminders, reminderAccountRevision, type ReminderAuthorityConfig } from './reminderAuthority'
import { createUserManagement, type UserManagementConfig } from './userManagement'
import type { ServiceOperation } from './operation'
import { readJson, RequestError } from './request'

async function state(db: DatabaseAdapter, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined): Promise<ReminderAuthorityState> {
  if (!config?.owner.issuer || !config.owner.subject) return { configured: false, canAppoint: false, canMaintain: false, revision: 0, maintainers: [] }
  return { configured: true, canAppoint: isReminderOwner(config, principal) && await canMaintainReminders(db, config, principal), canMaintain: await canMaintainReminders(db, config, principal),
    revision: Number((await db.queryOne('SELECT COALESCE(MAX(revision),0) AS revision FROM reminder_authority_events'))?.revision),
    maintainers: (await db.query('SELECT subject FROM reminder_maintainers WHERE issuer = ? AND active ORDER BY subject', [config.owner.issuer])).rows.map(r => String(r.subject)) }
}
export function resolveReminderAuthorityOperation(request: IncomingMessage, config?: ReminderAuthorityConfig, accounts?: UserManagementConfig): ServiceOperation | null {
  if (request.url?.split('?')[0] !== '/v1/reminder-authority' || !['GET','POST'].includes(request.method ?? '')) return null
  return { kind: 'reminder-authority', successStatus: 200, execute: async (db, actor, principal) => {
    if (request.method === 'GET') return state(db, config, principal)
    if (!isReminderOwner(config, principal) || !await canMaintainReminders(db, config, principal)) throw new RequestError('Only Avishka may appoint or remove Reminder Maintainers.', 403)
    principal = await verifyActiveKitActor(db, principal, accounts)
    const input = await readJson(request) as ReminderDesignationInput
    if (!input || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || typeof input.subject !== 'string' || !/^[a-f0-9-]{36}$/.test(input.subject) || typeof input.active !== 'boolean') throw new RequestError('Choose an existing staff account and refresh reminder authority.')
    if (!accounts || new URL('/auth/v1', accounts.url).href !== config!.owner.issuer) throw new RequestError('Account authority configuration is unavailable.', 503)
    // Provider lookup is outside every DB/movement lock. The durable lifecycle row
    // below rejects a deletion/disable that completed or is pending after this read.
    const targetVersion = await reminderAccountRevision(db,input.subject)
    const target = await createUserManagement(accounts).getUser(input.subject)
    if (input.active && (!target || target.disabled)) throw new RequestError('Choose an active existing staff account.', 409)
    const payload = { requestId: input.requestId, expectedRevision: input.expectedRevision, subject: input.subject, active: input.active }
    return db.transaction(async tx => {
      await lockKitCapabilities(tx)
      await tx.query('SELECT id FROM reminder_authority_guard WHERE id = 1 FOR UPDATE')
      if (!isReminderOwner(config, principal) || !await canMaintainReminders(tx, config, principal)) throw new RequestError('Only Avishka may appoint or remove Reminder Maintainers.', 403)
      const prior = await tx.queryOne('SELECT request_payload FROM reminder_authority_events WHERE request_id = ?', [input.requestId])
      if (prior) {
        if (!isDeepStrictEqual(prior.request_payload, payload)) throw new RequestError('Request ID already used with different designation details.', 409)
        return state(tx, config, principal)
      }
      const current = await state(tx, config, principal)
      if (current.revision !== input.expectedRevision) throw new RequestError('Reminder authority changed. Refresh before saving.', 409)
      if (input.subject === config!.owner.subject) throw new RequestError('Avishka has authority through trusted configuration; choose another staff account.')
      const actualVersion=await reminderAccountRevision(tx,input.subject)
      if(actualVersion.changing || actualVersion.version!==targetVersion.version)throw new RequestError('Account changed after lookup. Refresh before designation.',409)
      const lifecycle = await tx.queryOne('SELECT reservation, unavailable FROM reminder_account_lifecycle WHERE issuer = ? AND subject = ?', [config!.owner.issuer,input.subject])
      if (lifecycle?.reservation || (input.active && lifecycle?.unavailable)) throw new RequestError('Account change is pending or the account is unavailable. Refresh before appointing.', 409)
      await tx.query(`INSERT INTO reminder_maintainers(issuer,subject,active,entry_actor) VALUES (?,?,?,?) ON CONFLICT (issuer,subject) DO UPDATE SET active=EXCLUDED.active, entry_actor=EXCLUDED.entry_actor, entry_time=CURRENT_TIMESTAMP`, [config!.owner.issuer,input.subject,input.active,actor])
      await tx.query(`INSERT INTO reminder_authority_events(revision,request_id,request_payload,issuer,subject,active,entry_actor,actor_subject) VALUES (?,?,?::jsonb,?,?,?,?,?)`, [current.revision+1,input.requestId,JSON.stringify(payload),config!.owner.issuer,input.subject,input.active,actor,principal!.subject])
      return state(tx, config, principal)
    })
  } }
}
