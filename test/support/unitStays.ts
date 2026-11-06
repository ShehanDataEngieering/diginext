import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './database'
import { createTestAccount, signInTestAccount } from './authAccount'
import { startTestService } from './service'
import { loadTestEnvironment } from './environment'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import type { UnitAssignmentInput, UnitHistory } from '../../src/shared/ipc'

export async function unitStayFixture(now?: () => number, prepare?: (db: import('../../src/main/db/adapter').DatabaseAdapter) => Promise<void>, afterUpgrade?: (db: import('../../src/main/db/adapter').DatabaseAdapter) => Promise<void>, accountsFetch?: typeof globalThis.fetch, kitOwner = false) {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => { try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } } }
  try {
    await prepare?.(database.db)
    await upgradePostgresDatabase(database.db)
    await afterUpgrade?.(database.db)
    account = await createTestAccount()
    const session = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db, { now, accountsFetch, kitAuthority: kitOwner ? { issuer: `${loadTestEnvironment().SUPABASE_URL}/auth/v1`, subject: account.id } : undefined })
    const request = (path: string, method = 'GET', body?: unknown, authorization = `Bearer ${session.token}`) => fetch(`${service!.url}${path}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: authorization }, body: body === undefined ? undefined : JSON.stringify(body)
    })
    const json = async (path: string, method = 'GET', body?: unknown) => {
      const response = await request(path, method, body)
      assert.ok(response.ok, `${method} ${path} failed with ${response.status}: ${JSON.stringify(await response.clone().json())}`)
      return response.json()
    }
    const a = await json('/v1/projects', 'POST', { name: 'Equipment A', location: null, updatedBy: null, lastUpdatedDate: null })
    const b = await json('/v1/projects', 'POST', { name: 'Equipment B', location: null, updatedBy: null, lastUpdatedDate: null })
    const item = await json('/v1/items', 'POST', { category: 'Tools', name: 'History drill', initialStock: 0 })
    const event = (expectedRevision: number, fromProjectId: number | null, eventDate: string, eventOrder = 1): UnitAssignmentInput => ({
      requestId: randomUUID(), expectedRevision, fromProjectId, eventDate, eventOrder, assignedBy: { kind: 'name', name: 'Responsible equipment person' }, reason: ''
    })
    const unitInput = { itemId: item.id, serialId: 'HTTP-12', assignedProjectId: a.id, status: 'In Use' as const, auditDate: '2026-10-01', remarks: 'Original inspection', photoEvidenceRef: null, movement: event(0, null, '2026-11-02') }
    const unit = await json('/v1/item-units', 'POST', unitInput)
    const path = `/v1/item-units/${unit.id}`
    const history = async (): Promise<UnitHistory> => json(`${path}/history`)
    const state = async () => Promise.all(['/v1/projects', '/v1/items', '/v1/item-units', '/v1/transfers', '/v1/handovers', `/v1/projects/${a.id}/unit-history`, `/v1/projects/${b.id}/unit-history`].map((path) => json(path)))
    return { database, account, request, json, cleanup, a, b, item, event, unitInput, unit, path, history, state }
  } catch (e) { await cleanup(); throw e }
}
