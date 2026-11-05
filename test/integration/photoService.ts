import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { PostgresAdapter } from '../../src/main/db/postgresAdapter'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { loadTestEnvironment } from '../support/environment'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'

const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

async function photoFixture(storageFetch?: typeof globalThis.fetch) {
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
    service = await startTestService(database.db, { storageFetch })
    const request = (path: string, method = 'GET', body?: unknown) => fetch(`${service!.url}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { request, database, token, service, cleanup }
  } catch (error) { await cleanup(); throw error }
}

for (const writer of ['photo-log', 'new unit', 'edited unit', 'last photo-log cleanup'] as const) {
  test(`photo cleanup rejects a concurrent ${writer} reference before deleting the private object`, { timeout: 60_000 }, async () => {
    let reachedRemoval!: () => void
    const removalReached = new Promise<void>((resolve) => { reachedRemoval = resolve })
    let releaseRemoval!: () => void
    const removalReleased = new Promise<void>((resolve) => { releaseRemoval = resolve })
    const fixture = await photoFixture(async (input, init) => {
      if (init?.method === 'DELETE' && new URL(String(input)).pathname === '/storage/v1/object/photos') {
        reachedRemoval()
        await removalReleased
      }
      return fetch(input, init)
    })
    let deleting: Promise<Response> | undefined
    try {
      const uploaded = await fixture.request('/v1/photos', 'POST', { extension: '.png', dataBase64: pngBase64 })
      assert.equal(uploaded.status, 201)
      const { reference } = await uploaded.json()
      const item = await (await fixture.request('/v1/items', 'POST', { category: 'Test', name: 'Concurrent photo kit', initialStock: 0 })).json()
      const unitInput = { itemId: item.id, serialId: 'CONCURRENT-PHOTO-1', assignedProjectId: null,
        status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null, photoRefs: [] }
      const existing = writer === 'edited unit' ? await (await fixture.request('/v1/item-units', 'POST', unitInput)).json() : null
      const lastEntry = writer === 'last photo-log cleanup'
        ? await (await fixture.request('/v1/photo-log', 'POST', { label: 'Removed overview', photoEvidenceRef: reference, projectId: null })).json() : null
      deleting = fixture.request(lastEntry ? `/v1/photo-log/${lastEntry.id}` : `/v1/photos/${reference}`, 'DELETE')
      await Promise.race([removalReached, new Promise<never>((_, reject) => {
        const timer = setTimeout(() => reject(new Error('Controlled Storage removal was not reached.')), 15_000)
        timer.unref()
      })])
      const writing = writer === 'photo-log' || writer === 'last photo-log cleanup'
        ? await fixture.request('/v1/photo-log', 'POST', { label: 'Concurrent overview', photoEvidenceRef: reference, projectId: null })
        : await fixture.request(existing ? `/v1/item-units/${existing.id}` : '/v1/item-units', existing ? 'PUT' : 'POST',
          { ...unitInput, photoEvidenceRef: reference, photoRefs: [reference] })
      assert.equal(writing.status, 409, 'a save must reject a photo whose physical deletion has already started')
      assert.match((await writing.json()).error, /photo.*(removed|delet|available)/i)
      releaseRemoval()
      assert.equal((await deleting).status, 200)
      assert.deepEqual(await (await fixture.request('/v1/photo-log')).json(), [])
      const units = await (await fixture.request('/v1/item-units')).json()
      assert.equal(units.length, existing ? 1 : 0)
      if (existing) assert.deepEqual(units[0].photoRefs, [], 'a rejected stale edit must preserve the previous gallery')
      assert.equal(await (await fixture.request(`/v1/photos/${reference}`)).json(), null)
    } finally {
      releaseRemoval()
      await deleting?.catch(() => undefined)
      await fixture.cleanup()
    }
  })
}

test('photo cleanup preserves an authenticated reference save that is already committing', { timeout: 60_000 }, async () => {
  let removalAttempted = false
  const fixture = await photoFixture(async (input, init) => {
    if (init?.method === 'DELETE' && new URL(String(input)).pathname === '/storage/v1/object/photos') removalAttempted = true
    return fetch(input, init)
  })
  const control = new PostgresAdapter(fixture.database.connectionString, { schema: fixture.database.schema, maxConnections: 1 })
  const gateClass = randomInt(1, 2_000_000_000)
  const gateKey = randomInt(1, 2_000_000_000)
  let saving: Promise<Response> | undefined
  let deleting: Promise<Response> | undefined
  try {
    const uploaded = await fixture.request('/v1/photos', 'POST', { extension: '.png', dataBase64: pngBase64 })
    assert.equal(uploaded.status, 201)
    const { reference } = await uploaded.json()
    // A real database trigger holds the INSERT after application validation.
    // Its unique lock is only a fixture gate; no application action is replaced.
    await fixture.database.db.exec(`CREATE FUNCTION hold_photo_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(${gateClass}, ${gateKey}); RETURN NEW; END $$`)
    await fixture.database.db.exec('CREATE TRIGGER hold_photo_insert BEFORE INSERT ON photo_log FOR EACH ROW EXECUTE FUNCTION hold_photo_insert()')
    await control.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(?, ?)', [gateClass, gateKey])
      saving = fixture.request('/v1/photo-log', 'POST', { label: 'Committing overview', photoEvidenceRef: reference, projectId: null })
      const deadline = Date.now() + 15_000
      let writerPid: number | undefined
      while (!writerPid) {
        const waiting = await tx.queryOne("SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND classid = ? AND objid = ? AND NOT granted", [gateClass, gateKey])
        if (waiting) writerPid = Number(waiting.pid)
        else { if (Date.now() > deadline) throw new Error('Photo INSERT did not reach its controlled database gate.'); await delay(25) }
      }
      deleting = fixture.request(`/v1/photos/${reference}`, 'DELETE')
      while (!removalAttempted) {
        // Release as soon as cleanup either waits for this writer's lock or
        // reaches Storage. The outcome assertions below use public HTTP only.
        const waiting = await tx.queryOne(`SELECT 1 FROM pg_locks waiter JOIN pg_locks holder
          ON waiter.locktype = holder.locktype AND waiter.database = holder.database
          AND waiter.classid = holder.classid AND waiter.objid = holder.objid AND waiter.objsubid = holder.objsubid
          WHERE waiter.locktype = 'advisory' AND NOT waiter.granted AND holder.granted AND holder.pid = ?
          AND waiter.pid <> holder.pid AND holder.classid <> ? LIMIT 1`, [writerPid, gateClass])
        if (waiting) break
        if (Date.now() > deadline) throw new Error('Concurrent cleanup did not reach its database or Storage boundary.')
        await delay(25)
      }
    })
    assert.equal((await saving!).status, 201)
    assert.equal((await deleting!).status, 409, 'cleanup must wait for an in-flight reference save and preserve its original object')
    assert.equal(removalAttempted, false)
    const entries = await (await fixture.request('/v1/photo-log')).json()
    assert.equal(entries.length, 1)
    assert.equal(entries[0].photoEvidenceRef, reference)
    assert.equal(await (await fixture.request(`/v1/photos/${reference}`)).json(), `data:image/png;base64,${pngBase64}`)
  } finally {
    await Promise.allSettled([saving, deleting])
    await control.close()
    await fixture.cleanup()
  }
})

test('failed photo cleanup retains deletion intent and safely retries the exact object', { timeout: 60_000 }, async () => {
  let failRemoval = true
  const fixture = await photoFixture(async (input, init) => {
    if (failRemoval && init?.method === 'DELETE' && new URL(String(input)).pathname === '/storage/v1/object/photos') {
      return new Response(JSON.stringify({ error: 'Controlled ambiguous deletion' }), { status: 503 })
    }
    return fetch(input, init)
  })
  try {
    const { reference } = await (await fixture.request('/v1/photos', 'POST', { extension: '.png', dataBase64: pngBase64 })).json()
    const entry = await (await fixture.request('/v1/photo-log', 'POST', { label: 'Failed cleanup overview', photoEvidenceRef: reference, projectId: null })).json()
    assert.equal((await fixture.request(`/v1/photo-log/${entry.id}`, 'DELETE')).status, 200,
      'a failed object cleanup must not undo successful metadata deletion')
    assert.deepEqual(await (await fixture.request('/v1/photo-log')).json(), [])
    assert.equal(await (await fixture.request(`/v1/photos/${reference}`)).json(), `data:image/png;base64,${pngBase64}`)
    const stale = await fixture.request('/v1/photo-log', 'POST', { label: 'Stale editor', photoEvidenceRef: reference, projectId: null })
    assert.equal(stale.status, 409, 'an ambiguous physical deletion must not permit stale editors to recreate references')
    failRemoval = false
    assert.equal((await fixture.request(`/v1/photos/${reference}`, 'DELETE')).status, 200)
    assert.equal(await (await fixture.request(`/v1/photos/${reference}`)).json(), null)
  } finally { await fixture.cleanup() }
})

test('direct photo and photo-log HTTP operations reject missing invalid and forged staff identities', { timeout: 60_000 }, async () => {
  const fixture = await photoFixture()
  const { token, service } = fixture
  try {
    const signed = async (path: string, method = 'GET', body?: unknown) => {
      const response = await fetch(`${service!.url}${path}`, { method, headers: {
        Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'
      }, body: body === undefined ? undefined : JSON.stringify(body) })
      assert.equal(response.ok, true)
      return response.json()
    }
    const imported = await signed('/v1/photos', 'POST', { extension: '.png', dataBase64: pngBase64 })
    const entry = await signed('/v1/photo-log', 'POST', { label: 'Protected photo entry', photoEvidenceRef: imported.reference, projectId: null })
    const operations: { path: string; method: string; body?: unknown }[] = [
      { path: '/v1/photo-log', method: 'POST', body: { label: 'Unsigned photo entry', photoEvidenceRef: imported.reference, projectId: null } },
      { path: `/v1/photos/${imported.reference}`, method: 'GET' },
      { path: `/v1/photos/${imported.reference}`, method: 'DELETE' },
      { path: '/v1/photos', method: 'POST', body: { extension: '.png', dataBase64: pngBase64 } },
      { path: '/v1/photo-log', method: 'GET' },
      { path: `/v1/photo-log/${entry.id}/project`, method: 'PATCH', body: { projectId: null } },
      { path: `/v1/photo-log/${entry.id}`, method: 'DELETE' }
    ]
    const parts = token.split('.')
    const forged = `${parts[0]}.${parts[1]}.invalid-signature`
    for (const authorization of [undefined, 'Bearer not-a-session', `Bearer ${forged}`]) {
      for (const operation of operations) {
        const response = await fetch(`${service.url}${operation.path}`, { method: operation.method,
          headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
          body: operation.body === undefined ? undefined : JSON.stringify(operation.body) })
        assert.equal(response.status, 401, 'photo service must reject unverified object and photo-log operations')
        assert.deepEqual(Object.keys(await response.json()), ['error'])
      }
    }
    const entries = await signed('/v1/photo-log')
    assert.equal(entries.length, 1, 'rejected photo-log writes must leave persistence unchanged')
    assert.equal(entries[0].label, 'Protected photo entry')
    assert.equal(await signed(`/v1/photos/${imported.reference}`), `data:image/png;base64,${pngBase64}`)
    const retained = await fetch(`${service.url}/v1/photos/${imported.reference}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` }
    })
    assert.equal(retained.status, 409, 'direct deletion must refuse referenced private photos')
    assert.equal(await signed(`/v1/photos/${imported.reference}`), `data:image/png;base64,${pngBase64}`)
    const values = loadTestEnvironment()
    for (const path of [`/storage/v1/object/public/photos/${imported.reference}`, `/storage/v1/object/photos/${imported.reference}`]) {
      const unsigned = await fetch(`${values.SUPABASE_URL}${path}`, { headers: { apikey: values.VITE_SUPABASE_ANON_KEY } })
      assert.equal(unsigned.ok, false, 'private photo bytes must not be available through unsigned Storage access')
    }
  } finally { await fixture.cleanup() }
})

test('photo HTTP accepts image content only and rejects oversized uploads', { timeout: 60_000 }, async () => {
  const fixture = await photoFixture()
  const { token, service } = fixture
  try {
    for (const body of [
      { sourcePath: '/a/client/path/is/not/upload-content.png' },
      { extension: '.svg', dataBase64: Buffer.from('<svg></svg>').toString('base64') },
      { extension: '.png', dataBase64: 'invalid base64!' }
    ]) {
      const rejected = await fetch(`${service.url}/v1/photos`, { method: 'POST', headers: {
        Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'
      }, body: JSON.stringify(body) })
      assert.equal(rejected.status, 400, 'photo HTTP must reject paths unsupported formats and malformed content')
    }
    const tooLarge = Buffer.alloc(8_388_609)
    Buffer.from(pngBase64, 'base64').copy(tooLarge)
    const response = await fetch(`${service.url}/v1/photos`, { method: 'POST', headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'
    }, body: JSON.stringify({ extension: '.png', dataBase64: tooLarge.toString('base64') }) })
    assert.equal(response.status, 413, 'photo service must reject content larger than the upload limit')
    assert.match((await response.json()).error, /8 MB/)
    const entries = await fetch(`${service.url}/v1/photo-log`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(entries.status, 200)
    assert.deepEqual(await entries.json(), [])
  } finally { await fixture.cleanup() }
})

test('photo HTTP distinguishes a Storage outage from an absent object', { timeout: 60_000 }, async () => {
  const fixture = await photoFixture(async (input, init) => {
    if (String(input).includes('/storage/v1/object/photos/')) {
      return new Response(JSON.stringify({ error: 'Object not found' }), { status: 503 })
    }
    return fetch(input, init)
  })
  const { token, service } = fixture
  try {
    const response = await fetch(`${service.url}/v1/photos/photo-123-00000000000000000000000000000000.png`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    assert.equal(response.status, 503, 'Storage outages must not be classified as missing-photo success')
    assert.match((await response.json()).error, /unavailable/)
  } finally { await fixture.cleanup() }
})
