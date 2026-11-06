import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from './database'
import { createTestAccount, signInTestAccount } from './authAccount'
import { startTestService } from './service'

export const billInput = (change = {}) => ({ requestId: randomUUID(), maintenanceDate: '2025-12-31', description: 'Service', invoiceTotal: '1250', currency: 'SEK', ...change })
export async function maintenanceFixture(options: { serviceAuthKey?: string; storageFetch?: typeof globalThis.fetch } = {}) {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
  try {
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const session = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db, { authKey: options.serviceAuthKey, storageFetch: options.storageFetch })
    const request = (path: string, method = 'GET', body?: unknown, authorization = `Bearer ${session.token}`) => fetch(`${service!.url}${path}`, { method,
      headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    async function read<T>(path: string): Promise<T> { const r = await request(path); assert.equal(r.status, 200); return r.json() }
    async function create<T>(path: string, input: unknown): Promise<T> { const r = await request(path, 'POST', input); assert.equal(r.status, 201); return r.json() }
    return { database, account, session, service, request, read, create, cleanup }
  } catch (e) { await cleanup(); throw e }
}
