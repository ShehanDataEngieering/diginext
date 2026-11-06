import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { phoneFixture } from '../support/phone'

test('camera-scanned valuable unit offers required evidence capture after real sign-in', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    assert.equal((await f.request('/v1/projects', 'GET', undefined, '')).status, 401)
    await f.json(`/v1/valuable-units/${f.unit.id}`, 'PUT', { valuable: true, expectedRevision: 1 })
    assert.equal((await f.json('/v1/valuable-units'))[0].valuable, true)
    await f.signIn(f.page)
    await f.page.getByRole('combobox', { name: 'Destination project', exact: true }).selectOption(String(f.b.id))
    await f.scan(f.page)
    await expect(f.page.getByRole('heading', { name: 'HTTP-12', exact: true })).toBeVisible()
    await expect(f.page.getByLabel('Kit overview and optional extra photos', { exact: true }), 'valuable camera scan must offer real kit evidence capture').toBeVisible({ timeout: 3000 })
    assert.equal((await f.history()).movements.length, 1)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

const original = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=', 'base64')
const photo = { name: 'overview.png', mimeType: 'image/png', buffer: original }
type Fixture = Awaited<ReturnType<typeof phoneFixture>>
async function setup(f: Fixture, stock = true) {
  const unit = stock ? await f.json('/v1/item-units', 'POST', { ...f.unitInput, serialId: 'PHONE-SECOND', assignedProjectId: null, status: 'Available', movement: undefined }) : f.unit
  await f.json(`/v1/valuable-units/${unit.id}`, 'PUT', { valuable: true, expectedRevision: unit.movementRevision })
  await f.json(`/v1/valuable-units/${unit.id}/checklist`, 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
  return { unit, root: `/v1/valuable-units/${unit.id}`, state: async () => (await f.json('/v1/valuable-units')).find((s: import('../../src/shared/ipc').ValuableUnit) => s.history.unit.id === unit.id) as import('../../src/shared/ipc').ValuableUnit }
}
async function enter(f: Fixture, code: string, project: number, date = '2026-11-05') {
  await f.page.getByRole('combobox', { name: 'Destination project', exact: true }).selectOption(String(project))
  await f.scan(f.page, code)
  await expect(f.page.getByRole('heading', { name: code, exact: true })).toBeVisible()
  await f.page.getByLabel('Event date', { exact: true }).fill(date)
  await f.page.getByLabel('Event order', { exact: true }).fill('1')
  await f.page.getByLabel('Assigned by name', { exact: true }).fill('Actual phone responsible')
}
async function evidence(f: Fixture, extra = false) {
  await f.page.getByLabel('Kit overview and optional extra photos', { exact: true }).setInputFiles(extra ? [photo, { ...photo, name: 'extra.png' }] : photo)
  await f.page.getByLabel('The first photo clearly shows the kit and included parts', { exact: true }).check()
  await f.page.getByLabel('Component Motor', { exact: true }).selectOption('present')
  await f.page.getByLabel('Component Battery', { exact: true }).selectOption('present')
}
async function success(f: Fixture) {
  await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
  await expect(f.page.getByRole('status'), 'real kit save must confirm evidence and movement').toHaveText('Kit movement and evidence saved. Ready for next scan.', { timeout: 15000 })
}

test('phone valuable outgoing transfer and problem return retain originals and block real desktop reassignment', { timeout: 240000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  let desktop: Awaited<ReturnType<typeof import('../support/desktop').launchTestDesktop>> | undefined
  try {
    const kit = await setup(f)
    await f.signIn(f.page)
    await enter(f, 'PHONE-SECOND', f.a.id, '2026-11-03')
    await evidence(f, true); await success(f)
    const outgoing = await kit.state()
    assert.equal(outgoing.checks.length, 1)
    assert.equal(outgoing.checks[0].complete, true)
    assert.equal(outgoing.checks[0].photoRefs.length, 2, 'overview and optional extra originals both persist')
    assert.equal(outgoing.history.unit.assignedProjectId, f.a.id)
    await enter(f, 'PHONE-SECOND', f.b.id, '2026-11-04'); await evidence(f)
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status')).toHaveText('Confirm the cross-project transfer first.')
    await f.page.getByLabel('Confirm transfer', { exact: false }).check()
    await f.json(`/v1/item-units/${kit.unit.id}`, 'PUT', { ...outgoing.history.unit, remarks: 'Concurrent desktop metadata retained' })
    await success(f)
    const transferred = await kit.state()
    assert.equal(transferred.history.unit.remarks, 'Concurrent desktop metadata retained', 'valuable phone save preserves concurrent desktop metadata')
    assert.equal(transferred.history.movements.length, 2)
    await enter(f, 'PHONE-SECOND', f.a.id)
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await evidence(f); await f.page.getByLabel('Component Battery', { exact: true }).selectOption('missing')
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status')).toHaveText('Physical return saved with Review Hold. Reassignment blocked.', { timeout: 15000 })
    const returned = await kit.state()
    assert.equal(returned.history.unit.assignedProjectId, null, 'actual problematic phone return records physical location')
    assert.equal(returned.holds.length, 1, 'actual problematic phone return establishes hold')
    assert.deepEqual(returned.holds[0].reasons, ['missing: Battery'])
    assert.equal(returned.checks.length, 3)
    for (const check of returned.checks) for (const ref of check.photoRefs) assert.equal(await f.json(`/v1/photos/${ref}`), `data:image/png;base64,${original.toString('base64')}`, 'phone completed evidence retains original bytes')
    await enter(f, 'PHONE-SECOND', f.a.id, '2026-11-06'); await evidence(f)
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'phone fresh complete evidence cannot bypass held state').toContainText('Review Hold')
    const { launchTestDesktop } = await import('../support/desktop')
    const { signInDesktop } = await import('../support/desktopAuthorization')
    desktop = await launchTestDesktop({ serviceUrl: new URL((await f.request('/v1/projects')).url).origin })
    await signInDesktop(desktop)
    await desktop.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await desktop.page.getByLabel('Unit', { exact: true }).selectOption(String(kit.unit.id))
    await expect(desktop.page.getByText('Review Hold · reassignment blocked', { exact: true })).toBeVisible()
    await desktop.page.getByLabel('Kit destination', { exact: true }).selectOption(String(f.a.id))
    await desktop.page.getByLabel('Event date', { exact: true }).fill('2026-11-06')
    await desktop.page.getByLabel('Assigned by name', { exact: true }).fill('Desktop attempt')
    await desktop.page.getByRole('button', { name: 'Save kit movement', exact: true }).click()
    await expect(desktop.page.getByRole('alert'), 'separate native desktop must refuse phone return hold').toContainText('Review Hold')
    await f.json(kit.root + '/checklist', 'POST', { expectedVersion: 1, components: ['Changed current checklist'] })
    await f.json(`/v1/item-units/${kit.unit.id}`, 'PUT', { ...returned.history.unit, remarks: 'Edited later', photoRefs: [], photoEvidenceRef: null })
    assert.deepEqual((await kit.state()).checks, returned.checks, 'gallery and checklist edits cannot rewrite phone historical evidence')
    const ref = returned.checks[0].photoRefs[0]
    assert.equal((await f.request(`/v1/photos/${ref}`, 'DELETE')).status, 409, 'completed phone original remains pinned')
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Current kit refreshed.')
    await expect(f.page.getByText('Current checklist version: 2', { exact: true })).toBeVisible()
    await f.page.getByRole('region', { name: 'Original kit checks', exact: true }).locator('summary').first().click()
    await expect(f.page.getByRole('region', { name: 'Original kit checks', exact: true }).locator('details').first(), 'historical phone check must show captured checklist version').toContainText('Checklist version 1')
    await f.page.getByRole('button', { name: 'Open original kit photo', exact: true }).first().click()
    await expect(f.page.getByAltText('Original kit evidence', { exact: true })).toHaveAttribute('src', `data:image/png;base64,${original.toString('base64')}`)
  } catch (e) { throw f.redact(e) } finally { try { await desktop?.cleanup() } finally { await f.cleanup() } }
})

test('valuable partial uploads offline rollback and lost acknowledgement preserve one recoverable action', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const kit = await setup(f, false)
    await f.signIn(f.page); await enter(f, 'HTTP-12', f.b.id); await evidence(f, true)
    await f.page.getByLabel('Confirm transfer', { exact: false }).check()
    let uploads = 0
    const acknowledged: string[] = []
    f.page.on('response', async response => { if (response.url().endsWith('/v1/photos') && response.ok()) acknowledged.push((await response.json()).reference) })
    await f.page.route('**/v1/photos', async route => { uploads++; if (uploads === 2) await route.abort('failed'); else await route.continue() })
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'partial upload cannot fabricate movement success').toContainText('Network interrupted.', { timeout: 15000 })
    assert.equal((await kit.state()).checks.length, 0)
    assert.equal((await f.history()).movements.length, 1)
    await expect(f.page.getByText('1 original photos uploaded.', { exact: false })).toBeVisible()
    await expect(f.page.getByRole('combobox', { name: 'Destination project', exact: true })).toBeDisabled()
    await f.page.unroute('**/v1/photos')
    await f.context.setOffline(true)
    await f.page.getByRole('button', { name: 'Retry same kit save', exact: true }).click()
    await expect(f.page.getByRole('status'), 'valuable offline retry cannot claim success').toContainText('Internet required.')
    await f.context.setOffline(false)
    await f.database.db.exec(`CREATE FUNCTION phone26_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.id = ${f.unit.id} AND NEW.assigned_project_id = ${f.b.id} THEN RAISE EXCEPTION 'owned phone26 failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER phone26_fail BEFORE UPDATE ON item_units FOR EACH ROW EXECUTE FUNCTION phone26_fail()`)
    await f.page.getByRole('button', { name: 'Retry same kit save', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Service or save unavailable.', { timeout: 15000 })
    assert.equal((await kit.state()).checks.length, 0, 'real DB rollback leaves no false completed kit evidence')
    assert.equal((await f.history()).movements.length, 1)
    await f.database.db.exec('DROP TRIGGER phone26_fail ON item_units')
    let lost = false
    const bodies: string[] = []
    f.page.on('request', r => { if (r.url().endsWith('/move')) bodies.push(r.postData() ?? '') })
    await f.page.route('**/v1/valuable-units/*/move', async route => {
      if (!lost) { const response = await route.fetch(); assert.equal(response.status(), 200, 'fault must forward actual committed kit response'); lost = true; await route.abort('failed') }
      else await route.continue()
    })
    await f.page.getByRole('button', { name: 'Retry same kit save', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Network interrupted.', { timeout: 15000 })
    assert.equal((await kit.state()).checks.length, 1)
    await f.page.getByRole('button', { name: 'Retry same kit save', exact: true }).click()
    await expect(f.page.getByRole('status'), 'uncertain kit retry must confirm the one committed receipt').toHaveText('Kit movement and evidence saved. Ready for next scan.', { timeout: 15000 })
    assert.equal(bodies.length, 2)
    assert.equal(bodies[0], bodies[1], 'uncertain kit retries preserve exact request and original references')
    const state = await kit.state()
    assert.equal(state.checks.length, 1)
    assert.equal(state.history.movements.length, 2)
    assert.equal(state.checks[0].photoRefs.length, 2, 'partial upload retry retains acknowledged overview plus extra')
    assert.equal(state.checks[0].photoRefs[0], acknowledged[0], 'partial upload retry must retain the first acknowledged original reference')
    for (const ref of state.checks[0].photoRefs) assert.equal(await f.json(`/v1/photos/${ref}`), `data:image/png;base64,${original.toString('base64')}`)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('ordinary staff record incomplete valuable physical returns without reviewer authority', { timeout: 180000 }, async () => {
  const f = await phoneFixture()
  try {
    await f.json(`/v1/valuable-units/${f.unit.id}`, 'PUT', { valuable: true, expectedRevision: 1 })
    await f.signIn(f.page); await enter(f, 'HTTP-12', f.b.id)
    await expect(f.page.getByText('Reviewer approval unavailable to this account.', { exact: true })).toBeVisible()
    await expect(f.page.getByLabel('Approve an incomplete-check exception', { exact: true }), 'ordinary account must not gain exception approval').toHaveCount(0)
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'incomplete physical return must be saved with hold').toHaveText('Physical return saved with Review Hold. Reassignment blocked.', { timeout: 15000 })
    const state = (await f.json('/v1/valuable-units'))[0]
    assert.equal(state.history.unit.assignedProjectId, null)
    assert.equal(state.holds.length, 1)
    assert.equal(state.checks[0].complete, false)
    assert.equal(state.checks[0].exception, null)
    assert.ok(state.checks[0].missingFacts.includes('Overview photo missing'))
    assert.equal((await f.request('/v1/valuable-units/' + f.unit.id + '/move', 'POST', {}, '')).status, 401)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('valuable stale checklist and concurrent source movement are rejected until explicit refresh', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const kit = await setup(f, false)
    await f.signIn(f.page); await enter(f, 'HTTP-12', f.b.id); await evidence(f)
    await f.page.getByLabel('Confirm transfer', { exact: false }).check()
    await f.json(kit.root + '/checklist', 'POST', { expectedVersion: 1, components: ['Motor', 'Battery', 'Charger'] })
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'stale phone checklist must not complete movement').toContainText('Checklist changed', { timeout: 15000 })
    assert.equal((await kit.state()).checks.length, 0)
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByText('Current checklist version: 2', { exact: true })).toBeVisible()
    await evidence(f); await f.page.getByLabel('Component Charger', { exact: true }).selectOption('present')
    await f.page.getByLabel('Confirm transfer', { exact: false }).check()
    const ref = await f.json('/v1/photos', 'POST', { extension: '.png', dataBase64: original.toString('base64') })
    await f.json(kit.root + '/move', 'POST', { movement: f.event(1, f.a.id, '2026-11-04'), toProjectId: f.b.id,
      check: { checklistVersion: 2, photoRefs: [ref.reference], overviewConfirmed: true, answers: ['Motor', 'Battery', 'Charger'].map(component => ({ component, status: 'present' })), exceptionReason: null } })
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'stale phone source must not duplicate a concurrent movement').toContainText('Conflict.', { timeout: 15000 })
    assert.equal((await kit.state()).history.movements.length, 2)
    assert.equal((await kit.state()).checks.length, 1)
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('region', { name: 'Scanned unit', exact: true })).toContainText('Current project: Equipment B')
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('reviewer phone exceptions preserve missing facts and never clear a physical return hold', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const kit = await setup(f)
    await f.signIn(f.page); await enter(f, 'PHONE-SECOND', f.b.id, '2026-11-03')
    await f.page.getByLabel('Approve an incomplete-check exception', { exact: true }).check()
    await f.page.getByLabel('Exception approval reason', { exact: true }).fill('Explicit reviewer accepts incomplete outgoing evidence')
    await success(f)
    const outgoing = await kit.state()
    assert.equal(outgoing.checks[0].complete, false, 'reviewer exception cannot fabricate complete evidence')
    assert.ok(outgoing.checks[0].missingFacts.includes('Overview photo missing'))
    assert.equal(outgoing.checks[0].exception?.actor, f.account.email)
    assert.equal(outgoing.checks[0].exception?.reason, 'Explicit reviewer accepts incomplete outgoing evidence')
    await enter(f, 'PHONE-SECOND', f.a.id)
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await f.page.getByLabel('Approve an incomplete-check exception', { exact: true }).check()
    await f.page.getByLabel('Exception approval reason', { exact: true }).fill('Return received with incomplete evidence')
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status')).toHaveText('Physical return saved with Review Hold. Reassignment blocked.', { timeout: 15000 })
    const returned = await kit.state()
    assert.equal(returned.holds.length, 1, 'phone reviewer exception never releases return hold')
    assert.equal(returned.checks.length, 2)
    assert.equal(returned.checks[1].exception?.actor, f.account.email)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('review spaced exception reason confirms the actual committed receipt', { timeout: 120000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const kit = await setup(f)
    await f.signIn(f.page); await enter(f, 'PHONE-SECOND', f.b.id, '2026-11-03')
    await f.page.getByLabel('Approve an incomplete-check exception', { exact: true }).check()
    await f.page.getByLabel('Exception approval reason', { exact: true }).fill('  Accepted on site  ')
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect.poll(async () => (await kit.state()).checks.length).toBe(1)
    assert.equal((await kit.state()).checks[0].exception?.reason, 'Accepted on site', 'real trusted operation commits normalized exception reason')
    await expect(f.page.getByRole('status'), 'trimmed reviewer reason must confirm its actual saved receipt').toHaveText('Kit movement and evidence saved. Ready for next scan.', { timeout: 3000 })
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})

test('review return mode clears on explicit refresh and completed return before assigning available kit', { timeout: 180000 }, async () => {
  const f = await phoneFixture({ kitOwner: true })
  try {
    const kit = await setup(f)
    await f.signIn(f.page); await enter(f, 'PHONE-SECOND', f.b.id, '2026-11-03'); await evidence(f); await success(f)
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await f.page.getByRole('button', { name: 'Refresh kit / cancel', exact: true }).click()
    await expect(f.page.getByRole('status')).toContainText('Current kit refreshed.')
    await expect(f.page.getByLabel('Record physical return to stock', { exact: true }), 'authoritative refresh must clear previous return mode').not.toBeChecked()
    await f.page.getByLabel('Record physical return to stock', { exact: true }).check()
    await f.page.getByLabel('Event date', { exact: true }).fill('2026-11-04'); await evidence(f); await success(f)
    assert.equal((await kit.state()).history.unit.assignedProjectId, null)
    assert.equal((await kit.state()).holds.length, 0)
    await expect(f.page.getByLabel('Record physical return to stock', { exact: true })).toHaveCount(0)
    await f.page.getByLabel('Event date', { exact: true }).fill('2026-11-05'); await evidence(f)
    await f.page.getByRole('button', { name: 'Save assignment', exact: true }).click()
    await expect(f.page.getByRole('status'), 'available kit must assign after complete return without rescanning').toHaveText('Kit movement and evidence saved. Ready for next scan.', { timeout: 15000 })
    assert.equal((await kit.state()).history.unit.assignedProjectId, f.b.id)
    assert.equal((await kit.state()).history.movements.length, 3)
  } catch (e) { throw f.redact(e) } finally { await f.cleanup() }
})
