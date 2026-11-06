import { AccountActionNotApplied } from './userManagement'
import { randomUUID } from 'node:crypto'
import type { VerifiedPrincipal } from '../main/auth/verifySession'
import type { DatabaseAdapter } from '../main/db/adapter'
import { RequestError } from './request'

export async function reminderAccountRevision(db: DatabaseAdapter, subject: string): Promise<{version:string|null;changing:boolean}> {
  const row=await db.queryOne('SELECT reservation, in_flight FROM kit_account_actions WHERE subject = ?', [subject])
  return {version:row?String(row.reservation):null,changing:row?.in_flight===true}
}

export interface ReminderAuthorityConfig { owner: { issuer: string; subject: string } }
export function isReminderOwner(config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined): boolean {
  return !!config?.owner.issuer && !!config.owner.subject && principal?.issuer === config.owner.issuer && principal.subject === config.owner.subject
}
export async function canMaintainReminders(db: DatabaseAdapter, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined): Promise<boolean> {
  if (!config?.owner.subject || !principal || principal.issuer !== config.owner.issuer) return false
  const kit=await reminderAccountRevision(db,principal.subject)
  if(kit.changing || ('accountVersion' in principal && principal.accountVersion!==kit.version))return false
  const state = await db.queryOne('SELECT reservation, unavailable FROM reminder_account_lifecycle WHERE issuer = ? AND subject = ?', [principal.issuer, principal.subject])
  if (state?.reservation || state?.unavailable) return false
  if (isReminderOwner(config, principal)) return true
  return !!await db.queryOne('SELECT subject FROM reminder_maintainers WHERE issuer = ? AND subject = ? AND active', [principal.issuer, principal.subject])
}
export async function requireReminderMaintainer(db: DatabaseAdapter, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined): Promise<void> {
  if (!await canMaintainReminders(db, config, principal)) throw new RequestError('Only Avishka or an appointed Reminder Maintainer may change these records.', 403)
}


/** A durable target reservation spans provider I/O; no database transaction spans it.
 * Unknown provider outcomes retain the reservation and fail closed for designation.
 * The checked kit guard must wrap this same callback, never execute it separately.
 */
export async function withReminderAccountAction<T>(db: DatabaseAdapter, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal | undefined,
  target: { issuer: string; subject: string }, action: () => Promise<T>, unavailable?: boolean): Promise<T> {
  if (!config) {
    // Older released inventories have no reminder capability. Once installed,
    // persisted protections survive loss of runtime owner configuration.
    if (!(await db.queryOne("SELECT to_regclass('reminder_protected_owners') AS name"))?.name) return action()
    config = { owner: { issuer: target.issuer, subject: '' } }
  }
  const authority = config
  if (!principal || target.issuer !== config.owner.issuer) throw new RequestError('Account authority configuration is unavailable.', 503)
  const reservation = randomUUID()
  await db.transaction(async tx => {
    await tx.query('SELECT id FROM reminder_authority_guard WHERE id = 1 FOR UPDATE')
    const protectedTarget = isReminderOwner(authority, { ...principal, ...target }) || !!await tx.queryOne('SELECT subject FROM reminder_protected_owners WHERE issuer = ? AND subject = ?', [target.issuer,target.subject]) || !!await tx.queryOne('SELECT subject FROM reminder_maintainers WHERE issuer = ? AND subject = ? AND active', [target.issuer, target.subject])
    if (protectedTarget && !isReminderOwner(authority, principal) && !(principal.issuer === target.issuer && principal.subject === target.subject)) throw new RequestError('Only Avishka or the verified account owner may change this protected account.', 403)
    const state = await tx.queryOne('SELECT reservation FROM reminder_account_lifecycle WHERE issuer = ? AND subject = ?', [target.issuer, target.subject])
    if (state?.reservation) throw new RequestError('An account change is pending. Refresh before trying again.', 409)
    await tx.query(`INSERT INTO reminder_account_lifecycle(issuer,subject,reservation) VALUES (?,?,?)
      ON CONFLICT (issuer,subject) DO UPDATE SET reservation = EXCLUDED.reservation`, [target.issuer,target.subject,reservation])
  })
  let result: T
  try { result = await action() } catch (e) {
    // Input/conflict errors and explicit provider refusals are confirmed failures. Network/provider
    // failures may have taken effect: do not open a concurrent designation window.
    if (e instanceof AccountActionNotApplied) await db.query('UPDATE reminder_account_lifecycle SET reservation = NULL WHERE issuer = ? AND subject = ? AND reservation = ?', [target.issuer,target.subject,reservation])
    throw e
  }
  await db.query('UPDATE reminder_account_lifecycle SET reservation = NULL, unavailable = COALESCE(?, unavailable) WHERE issuer = ? AND subject = ? AND reservation = ?', [unavailable ?? null,target.issuer,target.subject,reservation])
  return result
}


/** Persist configured protection, never discover/bootstrap an owner from users. */
export async function rememberReminderOwner(db: DatabaseAdapter, config: ReminderAuthorityConfig | undefined, principal: VerifiedPrincipal): Promise<void> {
  if (!config?.owner.subject || !config.owner.issuer || principal.issuer !== config.owner.issuer) return
  await db.query('INSERT INTO reminder_protected_owners(issuer,subject) VALUES (?,?) ON CONFLICT DO NOTHING', [config.owner.issuer,config.owner.subject])
}
