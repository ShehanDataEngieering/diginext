import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { phoneFixture } from '../support/phone'
import { createTestAccount, signInTestAccount } from '../support/authAccount'

type Fixture = Awaited<ReturnType<typeof phoneFixture>>
const project = (f: Fixture) => f.page.getByRole('combobox', { name: 'Destination project', exact: true })
const region = (f: Fixture) => f.page.getByRole('region', { name: 'Scanned unit' })
async function begin(f: Fixture) {
  await f.signIn(f.page)
  await project(f).selectOption(String(f.b.id))
}
async function save(f: Fixture, transfer = false) {
  await region(f).getByLabel('Event date', { exact: true }).fill('2026-11-05')
  await region(f).getByLabel('Event order', { exact: true }).fill('2')
  await region(f).getByLabel('Assigned by name', { exact: true }).fill('Responsible scanner')
  if (transfer) await region(f).getByLabel('Confirm transfer', { exact: false }).check()
  await region(f).getByRole('button', { name: 'Save assignment', exact: true }).click()
  await expect(f.page.getByRole('status')).toHaveText('Assignment saved. Ready for next scan.')
}
async function snapshot(f: Fixture) {
  const units = await f.json('/v1/item-units')
  return { state: await Promise.all(['/v1/projects', '/v1/items', '/v1/item-units', '/v1/transfers', '/v1/handovers', `/v1/projects/${f.a.id}/unit-history`, `/v1/projects/${f.b.id}/unit-history`].map(path => f.json(path))), dashboard: await f.json('/v1/dashboard'),
    histories: await Promise.all(units.map((u: { id: number }) => f.json(`/v1/item-units/${u.id}/history`))) }
}

test('known unknown known camera journey preserves inventory, selection and real final save', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    const second = await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'PHONE-SECOND', assignedProjectId: null, status: 'Available', movement: undefined })
    await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'UNKNOWN-250', assignedProjectId: null, status: 'Available', movement: undefined })
    assert.deepEqual(await f.json('/v1/item-units?serialId=UNKNOWN-25'), [], 'positive successful empty exact lookup')
    assert.equal((await f.request('/v1/item-units?serialId=UNKNOWN-25', 'GET', undefined, '')).status, 401)
    await begin(f)
    await f.scan(f.page)
    await expect(region(f).getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await save(f, true)
    const before = await snapshot(f)
    const writes: string[] = []
    const observe = (r: import('playwright').Request) => { if (r.url().includes('/v1/') && r.method() !== 'GET') writes.push(r.method()) }
    f.page.on('request', observe)
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status'), 'successful empty lookup must show the confirmed desktop-registration outcome').toHaveText('Asset not found. Skip and continue; register on desktop.')
    await expect(region(f), 'unknown must not expose an unrelated found unit or mobile registration').toHaveCount(0)
    await expect(project(f), 'unknown must retain the selected destination').toHaveValue(String(f.b.id))
    assert.deepEqual(await snapshot(f), before, 'unknown leaves full public inventory and histories unchanged')
    await f.scan(f.page, 'BLANK')
    await expect(f.page.getByRole('button', { name: 'Stop camera', exact: true })).toBeVisible()
    await f.page.getByRole('button', { name: 'Stop camera', exact: true }).click()
    await expect(f.page.getByRole('region', { name: 'Camera scanner' })).toHaveCount(0)
    assert.deepEqual(writes, [], 'unknown and camera cancellation must issue no HTTP write or reservation')
    assert.deepEqual(await snapshot(f), before, 'camera cancellation after unknown remains write-free')
    await f.scan(f.page, 'PHONE-SECOND')
    await expect(region(f).getByRole('heading', { name: 'PHONE-SECOND', exact: true })).toBeVisible()
    await region(f).getByRole('button', { name: 'Refresh / cancel', exact: true }).click()
    await expect(region(f)).toHaveCount(0)
    assert.deepEqual(await snapshot(f), before, 'cancel decoded known unit remains write-free')
    assert.deepEqual(writes, [], 'cancel before save cannot write')
    f.page.off('request', observe)
    await f.scan(f.page, 'PHONE-SECOND')
    await expect(region(f).getByRole('heading', { name: 'PHONE-SECOND', exact: true })).toBeVisible()
    await save(f)
    const final = await f.json(`/v1/item-units/${second.id}/history`)
    assert.equal(final.unit.assignedProjectId, f.b.id, 'next known assignment actually persists after unknown')
    assert.equal(final.movements.length, 1)
    assert.equal((await f.history()).movements.length, 2)
    await expect(project(f)).toHaveValue(String(f.b.id))
    await f.page.reload()
    await expect(project(f)).toBeVisible()
    assert.equal((await f.json(`/v1/item-units/${second.id}/history`)).movements.length, 1)
    console.log(`LOCAL characterization: Chromium ${f.browser.version()}, real QR pixels/Auth/HTTP/disposable persistence; no phone acceptance`)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('lookup transport failure reports a read failure and permits camera retry without inventing a save', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    await begin(f)
    const before = await snapshot(f)
    let interrupted = false
    await f.page.route('**/v1/item-units?serialId=*', async route => {
      const response = await route.fetch()
      assert.equal(response.status(), 200, 'interrupt only an actual independently authenticated lookup response')
      interrupted = true
      await route.abort('failed')
    })
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status'), 'read transport failure must identify lookup retry without claiming a save').toHaveText('Network interrupted. Read failed. Retry online.')
    assert.equal(interrupted, true)
    await expect(region(f)).toHaveCount(0)
    assert.deepEqual(await snapshot(f), before, 'failed read must not change public inventory')
    await expect(project(f)).toHaveValue(String(f.b.id))
    await f.page.unroute('**/v1/item-units?serialId=*')
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    await f.scan(f.page)
    await expect(region(f).getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await save(f, true)
    assert.equal((await f.history()).unit.assignedProjectId, f.b.id)
    assert.equal((await f.history()).movements.length, 2)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('lookup service failure remains a failed read and recovers to empty then known inventory', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    await begin(f)
    const before = await snapshot(f)
    await f.context.setOffline(true)
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Internet required.')
    await f.context.setOffline(false)
    await f.database.db.exec('ALTER TABLE item_units RENAME TO owned28_units_unavailable')
    try {
      await f.scan(f.page, 'UNKNOWN-25')
      await expect(f.page.getByRole('status'), 'HTTP read failure must not be described as a save or absent asset').toHaveText('Read unavailable. Retry online.')
      await expect(region(f)).toHaveCount(0)
    } finally { await f.database.db.exec('ALTER TABLE owned28_units_unavailable RENAME TO item_units') }
    assert.deepEqual(await snapshot(f), before)
    await expect(project(f)).toHaveValue(String(f.b.id))
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    await f.scan(f.page)
    await expect(region(f).getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await save(f, true)
    assert.equal((await f.history()).unit.assignedProjectId, f.b.id)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('unknown continuation distinguishes rolled-back save and lost acknowledgement with one stable retry', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    await begin(f)
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    await f.scan(f.page)
    await expect(region(f).getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await region(f).getByLabel('Event date', { exact: true }).fill('2026-11-05')
    await region(f).getByLabel('Event order', { exact: true }).fill('2')
    await region(f).getByLabel('Assigned by name', { exact: true }).fill('Responsible scanner')
    await region(f).getByLabel('Confirm transfer', { exact: false }).check()
    const before = await snapshot(f)
    await f.database.db.exec(`CREATE FUNCTION owned28_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.id = ${f.unit.id} AND NEW.assigned_project_id = ${f.b.id} THEN RAISE EXCEPTION 'owned28 failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER owned28_fail BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION owned28_fail()`)
    await region(f).getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'failed write after unknown cannot claim not-found or success').toContainText('Service or save unavailable.')
    assert.deepEqual(await snapshot(f), before, 'failed write rolls back the whole public state')
    await f.database.db.exec('DROP TRIGGER owned28_fail ON item_units')
    const bodies: string[] = []
    let lost = false
    f.page.on('request', r => { if (r.url().endsWith('/assignment')) bodies.push(r.postData() ?? '') })
    await f.page.route('**/v1/item-units/*/assignment', async route => {
      if (!lost) { const response = await route.fetch(); assert.equal(response.status(), 200); lost = true; await route.abort('failed') }
      else await route.continue()
    })
    await region(f).getByRole('button', { name: 'Retry same save', exact: true }).click()
    await expect(f.page.getByRole('status'), 'lost write acknowledgement must remain an uncertain save').toHaveText('Network interrupted. Save outcome is unconfirmed; retry the same save online.')
    assert.equal((await f.history()).movements.length, 2, 'actual save committed before lost acknowledgement')
    await region(f).getByRole('button', { name: 'Retry same save', exact: true }).click()
    await expect(f.page.getByRole('status'), 'stable retry after unknown must report the one actual save').toHaveText('Assignment saved. Ready for next scan.')
    assert.equal((await f.history()).movements.length, 2, 'retry must not duplicate the movement')
    assert.equal(bodies.length, 2)
    assert.equal(bodies[0], bodies[1], 'uncertain continuation retry keeps the exact request identity')
    await expect(project(f)).toHaveValue(String(f.b.id))
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('lookup authentication denial is distinct from unknown and leaves independently read inventory unchanged', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  let observer: Awaited<ReturnType<typeof createTestAccount>> | undefined
  try {
    observer = await createTestAccount()
    const session = await signInTestAccount(observer.email, observer.password)
    const json: Fixture['json'] = async (path, method = 'GET', body) => {
      const response = await f.request(path, method, body, `Bearer ${session.token}`)
      assert.equal(response.status, 200, 'independent observer can read real saved inventory')
      return response.json()
    }
    const independent = { ...f, json }
    await begin(f)
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    const before = await snapshot(independent)
    await f.account.cleanup()
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status'), 'actual provider denial must never become not-found').toHaveText('Session expired. Sign out and sign in again.')
    await expect(region(f)).toHaveCount(0)
    assert.equal((await f.request('/v1/item-units?serialId=UNKNOWN-25')).status, 401)
    assert.deepEqual(await snapshot(independent), before, 'denied lookup cannot write or reserve an identity')
    await f.page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(f.page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  } catch (e) { throw f.redact(e) } finally { try { await observer?.cleanup() } finally { await f.cleanup() } }
})

test('unknown continuation refuses a known identity renamed between actual lookup and history', { timeout: 180000 }, async () => {
  let rename = false
  let afterRename: Awaited<ReturnType<typeof snapshot>> | undefined
  const f = await phoneFixture({ afterResponse: async (path, status) => {
    if (rename && path.startsWith('/v1/item-units?serialId=')) {
      assert.equal(status, 200, 'rename only after a real successful exact lookup')
      rename = false
      await f.json(f.path, 'PUT', { ...f.unitInput, movement: undefined, serialId: 'HTTP-125' })
      afterRename = await snapshot(f)
    }
  } })
  try {
    await begin(f)
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    rename = true
    await f.scan(f.page)
    await expect(f.page.getByRole('status'), 'renamed identity after unknown must fail before selecting a unit').toContainText('Identity changed.')
    await expect(region(f)).toHaveCount(0)
    assert.ok(afterRename)
    assert.deepEqual(await snapshot(f), afterRename)
    await expect(project(f)).toHaveValue(String(f.b.id))
    await f.scan(f.page, 'HTTP-125')
    await expect(region(f).getByRole('heading', { name: 'HTTP-125', exact: true })).toBeVisible()
    await save(f, true)
    assert.equal((await f.history()).unit.serialId, 'HTTP-125')
    assert.equal((await f.history()).unit.assignedProjectId, f.b.id)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('initial project read failure offers usable reload recovery before camera selection', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    const before = await snapshot(f)
    let aborted = false
    await f.page.route('**/v1/projects', async route => {
      const response = await route.fetch()
      assert.equal(response.status(), 200, 'abort only a real authenticated project read')
      aborted = true
      await route.abort('failed')
    })
    await f.signIn(f.page)
    await expect(f.page.getByRole('status'), 'initial project read cannot direct staff to an unavailable camera action').toHaveText('Network interrupted. Read failed. Retry online.')
    assert.equal(aborted, true)
    await expect(f.page.getByRole('button', { name: 'Start camera', exact: true })).toBeDisabled()
    await f.page.unroute('**/v1/projects')
    await f.page.getByRole('button', { name: 'Reload projects', exact: true }).click()
    await project(f).selectOption(String(f.b.id))
    await f.scan(f.page, 'UNKNOWN-25')
    await expect(f.page.getByRole('status')).toContainText('Asset not found.')
    assert.deepEqual(await snapshot(f), before)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})
