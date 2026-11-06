import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import type { VerifiedPrincipal } from '../main/auth/verifySession'
import type { ProviderPrincipal, KitCapabilities, KitReviewerInput } from '../shared/ipc'
import { AccountActionNotApplied, createUserManagement, type UserManagementConfig } from './userManagement'
import type { ServiceOperation } from './operation'
import { readJson, RequestError } from './request'

export async function lockKitCapabilities(db: DatabaseAdapter): Promise<void> {
  await db.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))', [':kit-capabilities'])
}
export function isKitOwner(principal: ProviderPrincipal | undefined, authority?: ProviderPrincipal): boolean {
  return !!authority?.issuer && !!authority.subject && principal?.issuer === authority.issuer && principal.subject === authority.subject
}
interface KitActor extends VerifiedPrincipal { accountVersion: string | null }
async function accountState(db: DatabaseAdapter, subject: string): Promise<{ version: string | null; changing: boolean }> {
  const row = await db.queryOne('SELECT reservation, in_flight FROM kit_account_actions WHERE subject = ?', [subject])
  return { version: row ? String(row.reservation) : null, changing: row?.in_flight === true }
}
async function currentKitActor(db: DatabaseAdapter, principal: KitActor | undefined): Promise<boolean> {
  if (!principal) return false
  const current = await accountState(db, principal.subject)
  return !current.changing && current.version === principal.accountVersion
}
export async function kitCapabilities(db: DatabaseAdapter, principal: KitActor | undefined, authority?: ProviderPrincipal): Promise<KitCapabilities> {
  return db.transaction(async (tx) => {
    await lockKitCapabilities(tx)
    // Remember only protection, from explicit trusted configuration. This record
    // cannot appoint anyone or grant powers when configuration is later absent.
    if (authority?.issuer && authority.subject && principal?.issuer === authority.issuer) {
      await tx.query(`INSERT INTO kit_authority_principals (issuer, subject, entry_actor) VALUES (?, ?, ?)
        ON CONFLICT (issuer, subject) DO NOTHING`, [authority.issuer, authority.subject, principal.email])
    }
    const accountChanging = !await currentKitActor(tx, principal)
    const canAppoint = !accountChanging && isKitOwner(principal, authority)
    const rows = (await tx.query(`SELECT DISTINCT ON (issuer, subject) issuer, subject, designated FROM kit_reviewer_events ORDER BY issuer, subject, id DESC`)).rows
    const reviewers = rows.filter((r) => r.designated === true).map((r) => ({ issuer: String(r.issuer), subject: String(r.subject) }))
    return { canAppoint, canReview: !accountChanging && !!authority?.issuer && !!authority.subject && !!principal && principal.issuer === authority.issuer &&
      (canAppoint || reviewers.some((r) => r.issuer === principal.issuer && r.subject === principal.subject)), reviewers }
  })
}
/** Provider I/O must finish before acquiring any database operation lock. */
export async function verifyActiveKitActor(db: DatabaseAdapter, principal: VerifiedPrincipal | undefined, provider?: UserManagementConfig): Promise<KitActor> {
  if (!principal || !provider) throw new RequestError('A verified staff account is required.', 403)
  const account = await accountState(db, principal.subject)
  if (account.changing) throw new RequestError('Account action is unresolved. Wait for confirmed completion or arrange trusted explicit reconciliation.', 409)
  const user = await createUserManagement(provider).getUser(principal.subject)
  if (!user || user.id !== principal.subject || user.disabled) throw new RequestError('The staff account is unavailable.', 403)
  return { ...principal, accountVersion: account.version }
}
export async function requireCurrentKitActor(db: DatabaseAdapter, principal: KitActor): Promise<void> {
  if (!await currentKitActor(db, principal)) throw new RequestError('Staff account changed. Verify the current session before trying again.', 403)
}
export async function requireKitReviewer(db: DatabaseAdapter, principal: KitActor, authority?: ProviderPrincipal): Promise<void> {
  if (!(await kitCapabilities(db, principal, authority)).canReview) throw new RequestError('A currently designated kit reviewer is required.', 403)
}
export function resolveKitReviewerOperation(request: IncomingMessage, provider?: UserManagementConfig, authority?: ProviderPrincipal): ServiceOperation | null {
  if (request.url?.split('?')[0] !== '/v1/kit-reviewers' || !['GET', 'POST'].includes(request.method ?? '')) return null
  return { kind: 'kit.reviewers', successStatus: 200, execute: async (db, actor, principal) => {
    const verified = await verifyActiveKitActor(db, principal, provider)
    if (request.method === 'GET') return kitCapabilities(db, verified, authority)
    const input = await readJson(request) as KitReviewerInput
    if (!input || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) ||
        typeof input.subject !== 'string' || !/^[a-f0-9-]{36}$/.test(input.subject) || typeof input.designated !== 'boolean' ||
        typeof input.reason !== 'string' || !input.reason.trim()) throw new RequestError('Choose staff, a designation and a reason.')
    if (!isKitOwner(verified, authority)) throw new RequestError('Only Avishka may appoint or remove kit reviewers.', 403)
    const targetState = await accountState(db, input.subject)
    if (targetState.changing) throw new RequestError('Account action is unresolved. Confirm completion or arrange trusted explicit reconciliation before designation.', 409)
    const target = input.designated ? await createUserManagement(provider!).getUser(input.subject) : null
    if (input.designated && (!target || target.disabled)) throw new RequestError('Choose an active staff account.')
    return db.transaction(async (tx) => {
      await lockKitCapabilities(tx)
      if (!(await kitCapabilities(tx, verified, authority)).canAppoint) throw new RequestError('Only Avishka may appoint reviewers.', 403)
      const actualTarget = await accountState(tx, input.subject)
      if (actualTarget.changing || actualTarget.version !== targetState.version) throw new RequestError('Account change in progress. Try again after refreshing staff.', 409)
      const prior = await tx.queryOne('SELECT request_payload FROM kit_reviewer_events WHERE request_id = ?', [input.requestId])
      const payload = { requestId: input.requestId, subject: input.subject, designated: input.designated, reason: input.reason.trim() }
      if (prior) {
        if (!isDeepStrictEqual(prior.request_payload, payload)) throw new RequestError('Request ID already used for a different designation.', 409)
      } else await tx.query(`INSERT INTO kit_reviewer_events (request_id, request_payload, issuer, subject, designated, reason, entry_actor, actor_principal)
        VALUES (?, ?::jsonb, ?, ?, ?, ?, ?, ?::jsonb)`, [input.requestId, JSON.stringify(payload), authority!.issuer, input.subject, input.designated, input.reason.trim(), actor, JSON.stringify(verified)])
      return kitCapabilities(tx, verified, authority)
    })
  } }
}

/** Reserve authorization before provider mutation; designation cannot race this reservation. */
export async function protectKitAccountAction<T>(db: DatabaseAdapter, target: string, principal: VerifiedPrincipal | undefined, authority: ProviderPrincipal | undefined, provider: UserManagementConfig, action: () => Promise<T>): Promise<T> {
  const verified = await verifyActiveKitActor(db, principal, provider)
  const reservation = randomUUID()
  await db.transaction(async (tx) => {
    await lockKitCapabilities(tx)
    if (!await currentKitActor(tx, verified)) throw new RequestError('Staff account changed. Verify the current session before trying again.', 403)
    const capabilities = await kitCapabilities(tx, verified, authority)
    const protectedTarget = target === authority?.subject || capabilities.reviewers.some((r) => r.subject === target) ||
      !!await tx.queryOne('SELECT subject FROM kit_authority_principals WHERE issuer = ? AND subject = ?', [verified.issuer, target])
    if (protectedTarget && !capabilities.canAppoint && verified.subject !== target) throw new RequestError('Only Avishka or the account owner may change this protected account.', 403)
    if ((await accountState(tx, target)).changing) throw new RequestError('Account action is unresolved. Wait for confirmed completion or arrange trusted explicit reconciliation.', 409)
    await tx.query(`INSERT INTO kit_account_actions (subject, reservation, in_flight) VALUES (?, ?, true)
      ON CONFLICT (subject) DO UPDATE SET reservation = EXCLUDED.reservation, in_flight = true`, [target, reservation])
  })
  const settle = async (): Promise<void> => {
    await db.query('UPDATE kit_account_actions SET in_flight = false WHERE subject = ? AND reservation = ?', [target, reservation])
  }
  try {
    const result = await action()
    await settle()
    return result
  } catch (error) {
    // A failed await does not cancel a provider write. Unknown effects retain the
    // reservation indefinitely; only explicit trusted reconciliation can resolve it.
    if (error instanceof AccountActionNotApplied) await settle()
    throw error
  }
}
