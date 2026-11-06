import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expect } from 'playwright/test'
import { launchTestDesktop } from '../support/desktop'
import { signInDesktop } from '../support/desktopAuthorization'

test('reviewer explicitly accepts a specific held kit as-is before reassignment', { timeout: 180000 }, async () => {
  const d = await launchTestDesktop({ kitOwner: true, prepareDatabase: async (db) => { await upgradePostgresDatabase(db); await addKitReviews(db) } })
  try {
    await signInDesktop(d)
    const held = await d.page.evaluate(async () => {
      const p = await window.api.projects.create({ name: 'Review destination', location: null, updatedBy: null, lastUpdatedDate: null })
      const item = await window.api.items.create({ category: 'Review', name: 'Held kit', initialStock: 0 })
      const unit = await window.api.itemUnits.create({ itemId: item.id, serialId: 'REVIEW22', assignedProjectId: null, status: 'Available', auditDate: null, remarks: null, photoEvidenceRef: null })
      await window.api.valuable.set(unit.id, { valuable: true, expectedRevision: 0 })
      await window.api.valuable.checklist(unit.id, { expectedVersion: 0, components: ['Motor', 'Battery'] })
      const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [{ component: 'Motor', status: 'present' as const }, { component: 'Battery', status: 'missing' as const }], exceptionReason: 'Transit accepted with missing battery and overview' }
      const movement = { requestId: crypto.randomUUID(), expectedRevision: 0, fromProjectId: null, eventDate: '2026-11-01', eventOrder: 1, assignedBy: { kind: 'name' as const, name: 'Responsible person' }, reason: '' }
      await window.api.valuable.move(unit.id, { movement, toProjectId: p.id, check })
      const state = await window.api.valuable.move(unit.id, { movement: { ...movement, requestId: crypto.randomUUID(), expectedRevision: 1, fromProjectId: p.id, eventDate: '2026-11-02' }, toProjectId: null, check: { ...check, exceptionReason: null } })
      return { state, p }
    })
    assert.equal(held.state.holds.length, 1, 'real persisted return must establish the held state before the review assertion')
    await d.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await d.page.getByLabel('Unit', { exact: true }).selectOption(String(held.state.history.unit.id))
    await expect(d.page.getByText('Review Hold · reassignment blocked', { exact: true })).toBeVisible()
    await expect(d.page.getByRole('button', { name: 'Release reviewed hold', exact: true }), 'current reviewer must be able to explicitly release this exact hold').toBeVisible({ timeout: 3000 })
    await d.page.getByLabel('Release decision').selectOption('as-is')
    await d.page.getByLabel('Release reason').fill('Spare kit approved for limited duty')
    await d.page.getByLabel('Reviewed condition').fill('Battery remains missing; motor usable')
    await d.electron.evaluate(() => {
      const original = globalThis.fetch
      Reflect.set(globalThis, '__kit22Intents', [])
      globalThis.fetch = async (input, init) => {
        if (String(input).endsWith('/release')) Reflect.get(globalThis, '__kit22Intents').push(init?.body)
        return original(input, init)
      }
    })
    await d.database.db.exec(`CREATE SEQUENCE ui_review_fault_seen; CREATE FUNCTION fail_ui_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM nextval('ui_review_fault_seen'); RAISE EXCEPTION 'Owned native review fault'; END $$;
      CREATE TRIGGER fail_ui_review AFTER INSERT ON kit_release_events FOR EACH ROW EXECUTE FUNCTION fail_ui_review()`)
    await d.page.getByRole('button', { name: 'Release reviewed hold', exact: true }).click()
    await expect(d.page.getByRole('alert')).toContainText('unavailable')
    await expect(d.page.getByLabel('Release reason')).toHaveValue('Spare kit approved for limited duty')
    await expect(d.page.getByLabel('Reviewed condition')).toHaveValue('Battery remains missing; motor usable')
    assert.equal((await d.database.db.queryOne('SELECT is_called FROM ui_review_fault_seen'))?.is_called, true, 'native fault must follow a real release event write')
    assert.equal((await d.page.evaluate(() => window.api.valuable.list()))[0].holds.length, 1, 'failed native release must leave the hold intact')
    await d.database.db.exec('DROP TRIGGER fail_ui_review ON kit_release_events')
    await d.page.getByRole('button', { name: 'Release reviewed hold', exact: true }).click()
    await expect(d.page.getByText('Review Hold · reassignment blocked', { exact: true })).toHaveCount(0)
    const intents = await d.electron.evaluate(() => Reflect.get(globalThis, '__kit22Intents') as string[])
    assert.equal(intents.length, 2, 'native retry sends exactly two real release attempts')
    assert.equal(intents[0], intents[1], 'retained native release form retries identical intent after actual rollback')
    await expect(d.page.getByText('Review Hold · reassignment blocked', { exact: true })).toHaveCount(0)
    const saved = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.equal(saved.holds.length, 0, 'explicit reviewed release makes the current hold inactive')
    assert.deepEqual(saved.checks, held.state.checks, 'review never rewrites original completed evidence')
    const returnCheck = d.page.getByRole('region', { name: 'Original kit checks' }).locator('details').last()
    await returnCheck.locator('summary').click()
    await expect(d.page.getByRole('button', { name: 'Append check correction', exact: true }), 'signed-in staff must have a separate append correction workflow').toBeVisible({ timeout: 3000 })
    await returnCheck.getByLabel('Correction reason').fill('Battery was recorded against the wrong case')
    await returnCheck.getByLabel('Corrected condition').fill('Battery found in the separate carry case')
    await d.page.getByRole('button', { name: 'Append check correction', exact: true }).click()
    await expect(d.page.getByText('Battery found in the separate carry case', { exact: true })).toBeVisible()
    await d.restart()
    await expect(d.page.getByRole('heading', { name: 'Main inventory' })).toBeVisible({ timeout: 30000 })
    const after = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.deepEqual(after.checks, held.state.checks, 'append correction preserves every original answer and checklist version')
    await d.page.getByRole('button', { name: 'Valuable units', exact: true }).click()
    await d.page.getByLabel('Unit', { exact: true }).selectOption(String(held.state.history.unit.id))
    await d.page.getByLabel('Kit destination', { exact: true }).selectOption(String(held.p.id))
    await d.page.getByLabel('Event date', { exact: true }).fill('2026-11-03')
    await d.page.getByLabel('Assigned by name', { exact: true }).fill('New responsible person')
    await d.page.getByLabel('Component Motor', { exact: true }).selectOption('present')
    await d.page.getByLabel('Component Battery', { exact: true }).selectOption('present')
    await d.page.getByRole('checkbox', { name: 'Approve an incomplete-check exception', exact: true }).check()
    await d.page.getByLabel('Exception approval reason', { exact: true }).fill('Explicit new outgoing overview exception')
    await d.page.getByRole('button', { name: 'Approve exception and save movement', exact: true }).click()
    await expect(d.page.getByText('Valuable individual unit · Current project: Review destination', { exact: true })).toBeVisible({ timeout: 30000 })
    const assigned = (await d.page.evaluate(() => window.api.valuable.list()))[0]
    assert.equal(assigned.history.revision, 3, 'native reviewed release permits actual checked reassignment')
    const requestCount = d.service.requests.length
    const denied = await d.page.evaluate(async (id) => {
      await window.api.auth.clearSession()
      const actions = [() => window.api.valuable.release(id, { requestId: crypto.randomUUID(), holdId: 1, expectedRevision: 3, decision: 'as-is', reason: 'Unauthorized', condition: 'Unauthorized' }),
        () => window.api.valuable.correct(id, { requestId: crypto.randomUUID(), checkRequestId: 'unavailable', expectedVersion: 0, reason: 'Unauthorized', condition: 'Unauthorized', answers: [], photoRefs: [] })]
      return Promise.all(actions.map(async action => { try { await action(); return 'allowed' } catch(e) { return String(e) } }))
    }, held.state.history.unit.id)
    for (const error of denied) assert.match(error, /Not authorized/, 'every new review IPC operation requires the bound live main session')
    assert.equal(d.service.requests.length, requestCount, 'rejected review IPC operations stop before HTTP')
  } catch (e) { throw d.redact(e) } finally { await d.cleanup() }
})

test('native held review distinguishes captured missing-part facts from the checklist effective at return commit', { timeout: 180000 }, async () => {
  const d=await launchTestDesktop({kitOwner:true,prepareDatabase:async db=>{await upgradePostgresDatabase(db);await addKitReviews(db)}})
  try{
    await signInDesktop(d)
    const held=await d.page.evaluate(async()=>{
      const p=await window.api.projects.create({name:'Stale captured kit',location:null,updatedBy:null,lastUpdatedDate:null})
      const i=await window.api.items.create({category:'Review',name:'Captured kit',initialStock:0})
      const u=await window.api.itemUnits.create({itemId:i.id,serialId:'CAPTURE22',assignedProjectId:null,status:'Available',auditDate:null,remarks:null,photoEvidenceRef:null})
      await window.api.valuable.set(u.id,{valuable:true,expectedRevision:0})
      await window.api.valuable.checklist(u.id,{expectedVersion:0,components:['Motor','Battery']})
      const check={checklistVersion:1,photoRefs:[],overviewConfirmed:false,answers:[{component:'Motor',status:'present' as const},{component:'Battery',status:'missing' as const}],exceptionReason:'Explicit transit exception'}
      const event={requestId:crypto.randomUUID(),expectedRevision:0,fromProjectId:null,eventDate:'2026-11-01',eventOrder:1,assignedBy:{kind:'name' as const,name:'Responsible'},reason:''}
      await window.api.valuable.move(u.id,{movement:event,toProjectId:p.id,check})
      await window.api.valuable.checklist(u.id,{expectedVersion:1,components:['Motor']})
      return window.api.valuable.move(u.id,{movement:{...event,requestId:crypto.randomUUID(),expectedRevision:1,fromProjectId:p.id,eventDate:'2026-11-02'},toProjectId:null,check:{...check,exceptionReason:null}})
    })
    assert.equal(held.holds.length,1,'native setup must record the actual stale physical return before review')
    await d.page.getByRole('button',{name:'Valuable units',exact:true}).click()
    await d.page.getByLabel('Unit',{exact:true}).selectOption(String(held.history.unit.id))
    const review=d.page.getByRole('group',{name:`Review hold #${held.holds[0].id}`,exact:true})
    await expect(review.getByText('Captured checklist version 1',{exact:true}),'native reviewer must see the original captured checklist version').toBeVisible({timeout:3000})
    await expect(review.getByText('Captured Battery: missing',{exact:true}),'native reviewer must see original submitted missing-part facts').toBeVisible()
    await expect(review.getByText(/Checklist changed since capture/)).toBeVisible()
  }catch(e){throw d.redact(e)}finally{await d.cleanup()}
})
