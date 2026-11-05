import assert from 'node:assert/strict'
import { test } from 'node:test'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { startTestService } from '../support/service'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { createItem } from '../../src/main/db/repositories/items'
import { createItemUnit } from '../../src/main/db/repositories/itemUnits'
import { createProject } from '../../src/main/db/repositories/projects'

test('direct dashboard HTTP requests require a verified staff identity', { timeout: 60_000 }, async () => {
  const database = await createTestDatabase()
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await upgradePostgresDatabase(database.db)
    service = await startTestService(database.db)
    const response = await fetch(`${service.url}/v1/dashboard`)
    assert.equal(response.status, 401, 'an anonymous caller must be rejected by the service itself')
    const body = await response.json()
    assert.equal('rows' in body, false, 'an unauthorized response must not expose inventory')
  } finally { try { await service?.cleanup() } finally { await database.cleanup() } }
})

test('direct dashboard HTTP verifies real sessions and rejects forged identity claims', { timeout: 60_000 }, async () => {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  try {
    await upgradePostgresDatabase(database.db)
    const item = await createItem(database.db, { category: 'Test', name: 'HTTP harness', initialStock: 2 })
    const project = await createProject(database.db, { name: 'HTTP Site', location: null, updatedBy: null, lastUpdatedDate: null })
    for (const [serialId, assignedProjectId] of [['HTTP-001', project.id], ['HTTP-002', null]] as const) {
      await createItemUnit(database.db, { itemId: item.id, serialId, assignedProjectId,
        status: assignedProjectId ? 'In Use' : 'Available', photoEvidenceRef: null, auditDate: null, remarks: null })
    }
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db)
    const authorized = await fetch(`${service.url}/v1/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(authorized.status, 200, 'a real staff identity must load the service dashboard')
    assert.deepEqual(await authorized.json(), { projects: [{ id: project.id, name: 'HTTP Site' }], rows: [{
      itemId: item.id, category: 'Test', name: 'HTTP harness', initialStock: 2,
      countsByProjectId: { [project.id]: 1 }, available: 1, totalUnits: 2, retired: 0
    }] })
    const forged = `${token.split('.').slice(0, 2).join('.')}.caller-invented-signature`
    for (const identity of ['not-a-session', forged]) {
      const denied = await fetch(`${service.url}/v1/dashboard`, { headers: { Authorization: `Bearer ${identity}` } })
      assert.equal(denied.status, 401, 'caller identity claims must be verified by the real Auth provider')
      assert.equal('rows' in await denied.json(), false)
    }
    await database.db.exec('ALTER TABLE projects RENAME COLUMN status TO unavailable_status')
    const failed = await fetch(`${service.url}/v1/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(failed.status, 503, 'a service query failure must return an unsuccessful HTTP status')
    const failure = await failed.json()
    assert.deepEqual(failure, { error: 'Inventory service is unavailable. Try again shortly.' })
    assert.doesNotMatch(JSON.stringify(failure), /unavailable_status|SELECT|column .* does not exist/)
  } finally {
    try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } }
  }
})
