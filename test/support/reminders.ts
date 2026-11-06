import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './database'
import { createTestAccount, signInTestAccount } from './authAccount'
import { startTestService } from './service'
import { loadTestEnvironment } from './environment'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { addReminderRecords } from '../../src/main/db/migrations/reminderRecords'
import type { DeadlineInput } from '../../src/shared/ipc'

/** Preliminary owned9→UNRELEASED13 only; no fake ledger entries for10–12. */
export async function prepareReminderDatabase(db: Parameters<typeof addReminderRecords>[0]): Promise<void> {
  await upgradePostgresDatabase(db)
  await db.exec(`DO $$ BEGIN
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON TABLES TO PUBLIC, anon, authenticated', current_schema());
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON SEQUENCES TO PUBLIC, anon, authenticated', current_schema());
  END $$;`)
  await db.transaction(addReminderRecords)
}
export function insuranceInput(change: Partial<DeadlineInput> = {}): DeadlineInput {
  return { requestId: randomUUID(), expectedRevision: 0, action: 'record', completionDate: null, reason: '', facts: { kind: 'insurance', company: 'Fixture insurer', policyNumber: 'LOCAL30', startDate: '2026-01-01', deadline: '2026-11-30', premium: '1250.50', currency: 'SEK' }, ...change }
}
export async function reminderFixture(options: { owner?: 'missing' | 'wrong-subject' | 'wrong-issuer'; accountsFetch?: typeof fetch; now?: () => number } = {}) {
  const values = loadTestEnvironment(), database = await createTestDatabase()
  const accounts: Awaited<ReturnType<typeof createTestAccount>>[] = []
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => {
    try { await service?.cleanup() } finally { try { const results=await Promise.allSettled(accounts.map(a=>a.cleanup())); if(results.some(r=>r.status==='rejected'))throw new Error('Owned reminder Auth cleanup failed.') } finally { await database.cleanup() } }
  }
  try {
    await prepareReminderDatabase(database.db)
    for (let i = 0; i < 3; i++) accounts.push(await createTestAccount())
    const [owner, staff, ordinary] = accounts
    const sessions = await Promise.all(accounts.map(a => signInTestAccount(a.email, a.password)))
    const issuer = new URL('/auth/v1', values.SUPABASE_URL).href
    service = await startTestService(database.db, { now: options.now, accountsFetch: options.accountsFetch, reminders: options.owner === 'missing' ? undefined : { owner: { issuer: options.owner === 'wrong-issuer' ? issuer + '/different-issuer' : issuer, subject: options.owner === 'wrong-subject' ? staff.id : owner.id } } })
    const request = (path: string, method = 'GET', body?: unknown, actor: 'owner' | 'staff' | 'ordinary' | 'anonymous' = 'owner') => fetch(service!.url + path, { method, headers: { ...(actor === 'anonymous' ? {} : { Authorization: `Bearer ${sessions[{ owner: 0, staff: 1, ordinary: 2 }[actor]].token}` }), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
    const read = async <T>(path: string, actor: 'owner' | 'staff' | 'ordinary' = 'owner'): Promise<T> => { const response = await request(path, 'GET', undefined, actor); assert.equal(response.status, 200, 'public read must succeed'); return response.json() as Promise<T> }
    const create = async <T>(path: string, body: unknown, actor: 'owner' | 'staff' | 'ordinary' = 'owner'): Promise<T> => { const response = await request(path, 'POST', body, actor); assert.ok([200,201].includes(response.status), `public save must succeed (${response.status})`); return response.json() as Promise<T> }
    return { database, owner, staff, ordinary, sessions, issuer, service, request, read, create, cleanup }
  } catch (e) { await cleanup(); throw e }
}
