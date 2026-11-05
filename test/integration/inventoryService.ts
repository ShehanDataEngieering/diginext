import assert from 'node:assert/strict'
import { test } from 'node:test'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createItem } from '../../src/main/db/repositories/items'
import { createProject } from '../../src/main/db/repositories/projects'
import { createItemUnit } from '../../src/main/db/repositories/itemUnits'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'

test('direct catalogue assignment and history operations reject unsigned callers without changing inventory', { timeout: 60_000 }, async () => {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await upgradePostgresDatabase(database.db)
    const item = await createItem(database.db, { category: 'Test', name: 'Protected catalogue', initialStock: 0 })
    const project = await createProject(database.db, { name: 'Protected site', location: null, updatedBy: null, lastUpdatedDate: null })
    const unitInput = { itemId: item.id, serialId: 'PROTECTED-HTTP-1', assignedProjectId: null, auditDate: null, remarks: null, status: 'Available' as const, photoEvidenceRef: null }
    const unit = await createItemUnit(database.db, unitInput)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db)
    const itemInput = { category: 'Test', name: 'Unsigned item', initialStock: 0 }
    const projectInput = { name: 'Unsigned site', location: null, updatedBy: null, lastUpdatedDate: null }
    const operations: { method: string; path: string; body?: unknown }[] = [
      { method: 'GET', path: '/v1/items' }, { method: 'POST', path: '/v1/items', body: itemInput },
      { method: 'PUT', path: `/v1/items/${item.id}`, body: itemInput }, { method: 'DELETE', path: `/v1/items/${item.id}` },
      { method: 'GET', path: '/v1/projects' }, { method: 'POST', path: '/v1/projects', body: projectInput },
      { method: 'PUT', path: `/v1/projects/${project.id}`, body: projectInput },
      { method: 'PATCH', path: `/v1/projects/${project.id}/status`, body: { status: 'completed' } },
      { method: 'GET', path: '/v1/item-units' }, { method: 'POST', path: '/v1/item-units', body: { ...unitInput, serialId: 'UNSIGNED-UNIT' } },
      { method: 'PUT', path: `/v1/item-units/${unit.id}`, body: { ...unitInput, serialId: 'UNSIGNED-EDIT' } },
      { method: 'DELETE', path: `/v1/item-units/${unit.id}` },
      { method: 'POST', path: '/v1/item-units/move', body: { unitIds: [unit.id], toProjectId: project.id, date: '2026-11-05', transferredBy: null, authorizedBy: null, notes: null } },
      { method: 'GET', path: '/v1/transfers' }, { method: 'GET', path: `/v1/transfers?projectId=${project.id}` }
    ]
    for (const [identityIndex, authorization] of [undefined, 'Bearer not-a-session'].entries()) {
      for (const operation of operations) {
        const body = operation.method === 'POST' && operation.path === '/v1/items'
          ? { ...operation.body as Record<string, unknown>, name: `Unsigned item ${identityIndex}` } : operation.body
        const response = await fetch(`${service.url}${operation.path}`, { method: operation.method,
          headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
          body: body === undefined ? undefined : JSON.stringify(body) })
        assert.equal(response.status, 401, `service must reject unsigned catalogue and assignment actions: ${operation.method} ${operation.path}`)
        assert.deepEqual(Object.keys(await response.json()), ['error'], 'unsigned responses must not expose inventory')
      }
    }
    const read = async (path: string) => {
      const response = await fetch(`${service!.url}${path}`, { headers: { Authorization: `Bearer ${token}` } })
      assert.equal(response.status, 200)
      return response.json()
    }
    const items = await read('/v1/items')
    assert.equal(items.length, 1, 'unsigned requests must not change catalogue persistence')
    assert.equal(items[0].name, 'Protected catalogue')
    const projects = await read('/v1/projects')
    assert.equal(projects.length, 1)
    assert.equal(projects[0].name, 'Protected site')
    assert.equal(projects[0].status, 'active')
    const units = await read('/v1/item-units')
    assert.equal(units.length, 1)
    assert.equal(units[0].serialId, 'PROTECTED-HTTP-1')
    assert.equal(units[0].assignedProjectId, null)
    assert.deepEqual(await read('/v1/transfers'), [])
  } finally {
    try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } }
  }
})
