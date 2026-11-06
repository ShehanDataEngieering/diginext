import assert from 'node:assert/strict'
import type { DatabaseAdapter } from '../../src/main/db/adapter'
import { randomUUID } from 'node:crypto'
import type { Item, ItemUnitWithDetails, Project, UnitAssignmentInput, ProviderPrincipal } from '../../src/shared/ipc'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from './database'
import { createTestAccount, signInTestAccount } from './authAccount'
import { startTestService } from './service'
import { loadTestEnvironment } from './environment'

export async function valuableFixture(options: { authority?: 'missing' | 'issuer' | 'subject'; storageFetch?: typeof fetch; accountsFetch?: typeof fetch; prepareDatabase?: (db: DatabaseAdapter) => Promise<void> } = {}) {
  const database = await createTestDatabase()
  const accounts: Awaited<ReturnType<typeof createTestAccount>>[] = []
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => { try { await service?.cleanup() } finally { try { for (const a of accounts) await a.cleanup() } finally { await database.cleanup() } } }
  try {
    // Owned-schema unsafe defaults qualify explicit migration ACL revocation.
    await database.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA "${database.schema}" GRANT ALL ON TABLES TO anon, authenticated`)
    await upgradePostgresDatabase(database.db)
    await options.prepareDatabase?.(database.db)
    const owner = await createTestAccount(); accounts.push(owner)
    const staff = await createTestAccount(); accounts.push(staff)
    const reviewer = await createTestAccount(); accounts.push(reviewer)
    const sessions = await Promise.all(accounts.map(a => signInTestAccount(a.email, a.password)))
    const values = loadTestEnvironment()
    const kitAuthority: ProviderPrincipal | undefined = options.authority === 'missing' ? undefined : { issuer: `${values.SUPABASE_URL}/auth/v1${options.authority === 'issuer' ? '/wrong' : ''}`, subject: options.authority === 'subject' ? randomUUID() : owner.id }
    service = await startTestService(database.db, { kitAuthority, storageFetch: options.storageFetch, accountsFetch: options.accountsFetch })
    const request = (path: string, method = 'GET', body?: unknown, who = 0) => fetch(`${service!.url}${path}`, { method, headers: { Authorization: `Bearer ${sessions[who].token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    const save = async <T>(path: string, method: string, input?: unknown, who = 0): Promise<T> => { const r = await request(path, method, input, who); assert.ok(r.ok, `public ${method} ${path} must succeed, received ${r.status}`); return r.json() }
    const p = await save<Project>('/v1/projects', 'POST', { name: 'Kit A', location: null, updatedBy: null, lastUpdatedDate: null })
    const q = await save<Project>('/v1/projects', 'POST', { name: 'Kit B', location: null, updatedBy: null, lastUpdatedDate: null })
    const item = await save<Item>('/v1/items', 'POST', { category: 'Existing kit category', name: 'Kit', initialStock: 0 })
    const unit = await save<ItemUnitWithDetails>('/v1/item-units', 'POST', { itemId: item.id, serialId: 'KIT21', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null })
    await save(`/v1/valuable-units/${unit.id}`, 'PUT', { valuable: true, expectedRevision: 0 })
    const movement = (change = {}): UnitAssignmentInput => ({ requestId: randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name', name: 'Kit responsible' }, reason: '', ...change })
    const move = (toProjectId: number | null, event = movement()) => ({ unitIds: [unit.id], toProjectId, date: event.eventDate, transferredBy: null, authorizedBy: null, notes: null, movement: { ...event, sources: [{ unitId: unit.id, fromProjectId: event.fromProjectId, expectedRevision: event.expectedRevision }] } })
    return { database, service, accounts, owner, staff, reviewer, sessions, request, save, p, q, item, unit, movement, move, cleanup }
  } catch (e) { await cleanup(); throw e }
}
