import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Vehicle } from '../../src/shared/ipc'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'

async function fixture() {
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const cleanup = async () => {
    try { await service?.cleanup() } finally { try { await account?.cleanup() } finally { await database.cleanup() } }
  }
  try {
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db)
    const request = (path: string, method = 'GET', body?: unknown, authorization: string | undefined = `Bearer ${token}`) => fetch(`${service!.url}${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { database, token, request, cleanup }
  } catch (error) { await cleanup(); throw error }
}

const van = { registrationNumber: 'AB 12 345', vehicleType: 'Van', owner: 'Diginext' }

test('vehicle service rejects unverified list create and detail requests without changing saved records', { timeout: 60_000 }, async () => {
  const run = await fixture()
  try {
    const created = await run.request('/v1/vehicles', 'POST', van)
    assert.equal(created.status, 201)
    const vehicle = await created.json()
    const [header, payload] = run.token.split('.')
    for (const authorization of ['', 'Bearer invalid-token', `Bearer ${header}.${payload}.forged-signature`]) {
      for (const operation of [
        { path: '/v1/vehicles', method: 'GET', body: undefined },
        { path: '/v1/vehicles', method: 'POST', body: { ...van, registrationNumber: 'UNSIGNED' } },
        { path: `/v1/vehicles/${vehicle.id}`, method: 'GET', body: undefined }
      ]) {
        const response = await run.request(operation.path, operation.method, operation.body, authorization)
        assert.equal(response.status, 401, 'vehicle operations must reject unverified callers at the service boundary')
        assert.deepEqual(Object.keys(await response.json()), ['error'])
      }
    }
    const rows = await (await run.request('/v1/vehicles')).json()
    assert.equal(rows.length, 1, 'rejected vehicle creates must leave persistence unchanged')
    assert.deepEqual(rows[0], { id: vehicle.id, ...van })
    assert.deepEqual(await (await run.request(`/v1/vehicles/${vehicle.id}`)).json(), rows[0])
  } finally { await run.cleanup() }
})

test('vehicle service preserves registration type and owner text and rejects incomplete input', { timeout: 60_000 }, async () => {
  const run = await fixture()
  try {
    for (const body of [null, [], {}, { ...van, registrationNumber: '' }, { ...van, registrationNumber: '  ' },
      { ...van, registrationNumber: 42 }, { vehicleType: 'Van', owner: 'Diginext' },
      { ...van, vehicleType: '' }, { ...van, vehicleType: '  ' }, { ...van, vehicleType: 42 },
      { registrationNumber: 'AB 12 345', owner: 'Diginext' }, { ...van, owner: '' },
      { ...van, owner: '  ' }, { ...van, owner: null }, { registrationNumber: 'AB 12 345', vehicleType: 'Van' }]) {
      const response = await run.request('/v1/vehicles', 'POST', body)
      assert.equal(response.status, 400, 'vehicle creation must require registration type and owner')
    }
    assert.deepEqual(await (await run.request('/v1/vehicles')).json(), [])
    const inputs = [
      van,
      { registrationNumber: 'CD-67-890', vehicleType: 'Pickup / 4×4', owner: 'Århus equipment' },
      { registrationNumber: 'EF 0042', vehicleType: 'Electric van', owner: "O'Brien Leasing" },
      { registrationNumber: 'GH 5678', vehicleType: 'Trailer', owner: 'Owned & operated' },
      { registrationNumber: 'JK-9012', vehicleType: 'Service truck', owner: 'Müller GmbH' },
      { registrationNumber: 'LM 3456', vehicleType: 'Minibus', owner: 'Company (DK)' },
      { registrationNumber: 'NP 7890', vehicleType: 'Rental van', owner: 'Lease partner A/S' },
      { registrationNumber: 'QR 1234', vehicleType: 'Box truck', owner: 'Diginext — Copenhagen' },
      { registrationNumber: 'ST-5678', vehicleType: 'Crew vehicle', owner: 'Site team' },
      { registrationNumber: 'UV 9012', vehicleType: 'Passenger car', owner: 'Fleet partner' }
    ]
    const saved: Vehicle[] = []
    for (const input of inputs) {
      const response = await run.request('/v1/vehicles', 'POST', {
        registrationNumber: ` ${input.registrationNumber} `, vehicleType: ` ${input.vehicleType} `, owner: ` ${input.owner} `
      })
      assert.equal(response.status, 201)
      const record = await response.json()
      assert.deepEqual(record, { id: record.id, ...input }, 'saved vehicle fields must preserve their original text after trimming surrounding space')
      assert.deepEqual(await (await run.request(`/v1/vehicles/${record.id}`)).json(), record,
        'vehicle lookup must return the requested saved record')
      saved.push(record)
    }
    const list = await run.request('/v1/vehicles')
    assert.equal(list.status, 200)
    const rows = await list.json()
    rows.sort((a: { id: number }, b: { id: number }) => a.id - b.id)
    assert.deepEqual(rows, saved, 'vehicle list must retain every saved registration type and owner')
    assert.equal(new Set(saved.map((record) => record.id)).size, inputs.length)
    for (const record of saved) assert.deepEqual(await (await run.request(`/v1/vehicles/${record.id}`)).json(), record,
      'vehicle lookup must return the requested saved record after other vehicles are registered')
    const missing = await run.request('/v1/vehicles/2147483647')
    assert.equal(missing.status, 404, 'missing vehicles must not return another record or a successful empty detail')
    for (const id of ['0', '-1', '1.5', 'abc', '9007199254740992']) {
      const response = await run.request(`/v1/vehicles/${id}`)
      assert.ok([400, 404].includes(response.status), 'invalid vehicle identities must not select another record')
    }
  } finally { await run.cleanup() }
})

test('vehicle service reports a real failed save without returning a fictional vehicle and permits retry', { timeout: 60_000 }, async () => {
  const run = await fixture()
  try {
    await run.database.db.exec("ALTER TABLE vehicles ADD CONSTRAINT controlled_save_failure CHECK (owner <> 'Controlled failure')")
    const rejected = await run.request('/v1/vehicles', 'POST', { ...van, owner: 'Controlled failure' })
    assert.equal(rejected.status, 503, 'failed vehicle persistence must remain an unsuccessful request')
    const body = await rejected.json()
    assert.deepEqual(Object.keys(body), ['error'])
    assert.match(body.error, /unavailable/)
    assert.doesNotMatch(body.error, /controlled_save_failure|INSERT|postgres/i)
    assert.deepEqual(await (await run.request('/v1/vehicles')).json(), [])
    await run.database.db.exec('ALTER TABLE vehicles DROP CONSTRAINT controlled_save_failure')
    const recovered = await run.request('/v1/vehicles', 'POST', { ...van, owner: 'Controlled failure' })
    assert.equal(recovered.status, 201)
    const saved = await recovered.json()
    assert.deepEqual(saved, { id: saved.id, ...van, owner: 'Controlled failure' })
    assert.deepEqual(await (await run.request('/v1/vehicles')).json(), [saved], 'retry must persist exactly one vehicle after the real failure recovers')
    assert.deepEqual(await (await run.request(`/v1/vehicles/${saved.id}`)).json(), saved)
  } finally { await run.cleanup() }
})

test('vehicle service exposes read failures without private diagnostics and recovers the saved list and selected detail', { timeout: 60_000 }, async () => {
  const run = await fixture()
  try {
    const created = await run.request('/v1/vehicles', 'POST', van)
    assert.equal(created.status, 201)
    const saved = await created.json()
    await run.database.db.exec('ALTER TABLE vehicles RENAME TO controlled_unavailable_vehicles')
    for (const path of ['/v1/vehicles', `/v1/vehicles/${saved.id}`]) {
      const failed = await run.request(path)
      assert.equal(failed.status, 503, 'failed vehicle reads must remain unsuccessful HTTP requests')
      const body = await failed.json()
      assert.deepEqual(Object.keys(body), ['error'])
      assert.match(body.error, /unavailable/)
      assert.doesNotMatch(body.error, /controlled_unavailable_vehicles|SELECT|postgres|relation/i)
    }
    await run.database.db.exec('ALTER TABLE controlled_unavailable_vehicles RENAME TO vehicles')
    const list = await run.request('/v1/vehicles')
    assert.equal(list.status, 200)
    assert.deepEqual(await list.json(), [saved], 'read recovery must return the real saved register')
    const detail = await run.request(`/v1/vehicles/${saved.id}`)
    assert.equal(detail.status, 200)
    assert.deepEqual(await detail.json(), saved, 'read recovery must return the originally selected vehicle')
  } finally { await run.cleanup() }
})
