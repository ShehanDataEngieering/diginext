import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { ownedIdentity } from '../support/ownedIdentity'
import { loadTestEnvironment } from '../support/environment'
import type { VehicleHistory, VehicleMoveInput } from '../../src/shared/ipc'

test('account service capability owns responsible lookup failures corrections and retained vehicle snapshots', { timeout: 120_000 }, async () => {
  const values = loadTestEnvironment()
  const secrets = new Set(Object.values(values).filter((v) => v.length > 15))
  const password = `Test-${randomUUID()}-aA1!`
  secrets.add(password)
  const database = await createTestDatabase()
  let actor: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let identity: Awaited<ReturnType<typeof ownedIdentity>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  let responsibleId = ''
  let failing = false
  let lookupRequests = 0
  try {
    await upgradePostgresDatabase(database.db)
    actor = await createTestAccount(); secrets.add(actor.password)
    const session = await signInTestAccount(actor.email, actor.password); secrets.add(session.token)
    identity = await ownedIdentity()
    service = await startTestService(database.db, { accountsFetch: async (input, init) => {
      const url = new URL(String(input))
      if (init?.method === 'GET' && url.pathname === `/auth/v1/admin/users/${responsibleId}`) {
        lookupRequests++
        if (failing) return Response.json({ diagnostic: 'synthetic-private-provider-body' }, { status: 503 })
      }
      return fetch(input, init)
    } })
    const request = (path: string, method = 'GET', body?: unknown) => fetch(`${service!.url}${path}`, {
      method, headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json', 'x-actor-email': 'forged@example.com' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const json = async (path: string, method = 'GET', body?: unknown) => {
      const response = await request(path, method, body)
      assert.ok(response.ok, `composition ${method} must succeed with public state (${response.status})`)
      return response.json()
    }
    const user = await json('/v1/users', 'POST', { email: identity.email, password })
    responsibleId = user.id; identity.recordId(user.id)
    const project = await json('/v1/projects', 'POST', { name: 'Composition project', location: null, updatedBy: null, lastUpdatedDate: null })
    const vehicle = await json('/v1/vehicles', 'POST', { registrationNumber: 'COMPOSE 08 15', vehicleType: 'Van', owner: 'Disposable' })
    const path = `/v1/vehicles/${vehicle.id}`
    const first: VehicleMoveInput = { requestId: randomUUID(), expectedRevision: 0, fromProjectId: null, toProjectId: project.id,
      eventDate: '2026-11-02', eventOrder: 1, odometerKm: '100.001', reason: '',
      assignedBy: { kind: 'account', accountId: user.id, name: 'Caller invented name' } }
    let history: VehicleHistory = await json(`${path}/movements`, 'POST', first)
    assert.equal(history.movements[0].assignedBy.name, identity.email, 'composed account snapshot must come from the trusted account provider')
    assert.equal(history.movements[0].entryActor, actor.email, 'composed entry actor must come from independent service verification')
    const next = { ...first, requestId: randomUUID(), expectedRevision: 1, fromProjectId: project.id, toProjectId: null, eventDate: '2026-11-03', odometerKm: '101' }
    failing = true
    const failed = await request(`${path}/movements`, 'POST', next)
    assert.equal(failed.status, 503, 'responsible lookup must use the service-owned account provider capability')
    assert.deepEqual(await failed.json(), { error: 'Inventory service is unavailable. Try again shortly.' })
    assert.equal((await json(`${path}/history`)).revision, 1, 'failed account lookup must persist no vehicle movement')
    failing = false
    history = await json(`${path}/movements`, 'POST', next)
    const correction = { requestId: randomUUID(), expectedRevision: 2, movementId: history.movements[0].id,
      replacement: { ...first, eventDate: '2026-11-01', assignedBy: { ...first.assignedBy, name: 'Forged correction name' } }, reason: 'Actual earlier arrival' }
    failing = true
    assert.equal((await request(`${path}/corrections`, 'POST', correction)).status, 503, 'correction lookup must use the same service-owned account capability')
    assert.equal((await json(`${path}/history`)).revision, 2)
    failing = false
    history = await json(`${path}/corrections`, 'POST', correction)
    assert.equal(history.corrections[0].replacement!.assignedBy.name, identity.email, 'correction must snapshot the provider account name')
    assert.equal(history.corrections[0].entryActor, actor.email)
    await json(`/v1/users/${user.id}`, 'DELETE')
    assert.equal((await request(`${path}/movements`, 'POST', first)).status, 200, 'saved move retry must retain its snapshot after account deletion')
    assert.equal((await request(`${path}/corrections`, 'POST', correction)).status, 200, 'saved correction retry must retain its snapshot after account deletion')
    assert.equal((await request(`${path}/movements`, 'POST', { ...next, requestId: randomUUID(), expectedRevision: 3, fromProjectId: null, toProjectId: project.id, eventDate: '2026-11-04' })).status, 400,
      'new movement must reject a deleted responsible account')
    assert.ok(lookupRequests >= 6, 'all new responsible-account reads must cross the account provider boundary')
    history = await json(`${path}/history`)
    assert.equal(history.movements[0].assignedBy.name, identity.email)
    assert.equal(history.revision, 3)
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error)
    for (const secret of secrets) message = message.replaceAll(secret, '[redacted]')
    const sanitized = new Error(message)
    if (error instanceof Error && error.name === 'AssertionError') Object.assign(sanitized, { name: 'AssertionError', code: 'ERR_ASSERTION' })
    throw sanitized
  } finally {
    try { await service?.cleanup() } finally { try { await identity?.cleanup() } finally { try { await actor?.cleanup() } finally { await database.cleanup() } } }
  }
})
