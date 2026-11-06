import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit, KitReleaseInput, KitCorrectionInput } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

async function heldFixture(options: Parameters<typeof valuableFixture>[0] = {}) {
  const r = await valuableFixture({ ...options, prepareDatabase: addKitReviews })
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor', 'Battery'] })
    const check = { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [{ component: 'Motor', status: 'present' }, { component: 'Battery', status: 'missing' }], exceptionReason: 'Explicit transit exception' }
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check })
    const held = await r.save<ValuableUnit>(root + '/move', 'POST', { movement: r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' }), toProjectId: null, check: { ...check, exceptionReason: null } })
    const release = (): KitReleaseInput => ({ requestId: randomUUID(), holdId: held.holds[0].id, expectedRevision: 2, decision: 'as-is', reason: 'Limited duty accepted', condition: 'Battery missing; motor usable' })
    const correction = (): KitCorrectionInput => ({ requestId: randomUUID(), checkRequestId: held.holds[0].requestId, expectedVersion: 0, reason: 'Battery was in the separate case', condition: 'Battery recovered', answers: [{ component: 'Battery', status: 'present' }], photoRefs: [] })
    return { ...r, root, held, release, correction, state: async () => (await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET'))[0] }
  } catch (e) { await r.cleanup(); throw e }
}

test('release denies ordinary revoked forged missing-configuration and stale actors then permits a current designated reviewer', { timeout: 180000 }, async () => {
  const r = await heldFixture()
  try {
    const input = r.release()
    assert.equal((await r.request(r.root + '/release', 'POST', { ...input, isAdmin: true, entryActor: r.owner.email }, 1)).status, 403, 'ordinary staff cannot forge release authority')
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'Review duty' })
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: false, reason: 'Duty ended' })
    assert.equal((await r.request(r.root + '/release', 'POST', input, 2)).status, 403, 'revoked reviewer cannot release with a stale valid session')
    assert.equal((await r.request(r.root + '/release', 'POST', { ...input, expectedRevision: 1 })).status, 409, 'stale movement revision cannot release a hold')
    assert.equal((await r.request(r.root + '/release', 'POST', { ...input, holdId: input.holdId + 100 })).status, 409, 'review must target the exact current hold')
    for (const missing of [{ reason: '' }, { condition: ' ' }]) assert.equal((await r.request(r.root + '/release', 'POST', { ...input, ...missing })).status, 400, 'as-is release requires recorded reason and condition')
    assert.deepEqual((await r.state()).holds, r.held.holds, 'every denied release retains the current hold')
    await r.save('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.reviewer.id, designated: true, reason: 'New review duty' })
    const before = Date.now()
    const saved = await r.save<ValuableUnit>(r.root + '/release', 'POST', { ...input, entryActor: 'forged', entryTime: '1999-01-01T00:00:00Z' }, 2)
    assert.equal(saved.holds.length, 0, 'a currently designated reviewer may release the exact reviewed hold')
    assert.equal(saved.releases[0].entryActor, r.reviewer.email, 'release actor is authenticated independently from submitted fields')
    assert.ok(Date.parse(saved.releases[0].entryTime) >= before - 2000, 'release Entry Time comes from the database')
  } finally { await r.cleanup() }
  for (const authority of ['missing', 'issuer', 'subject'] as const) {
    // Missing/mismatched configured identity cannot designate a reviewer or release.
    const r = await valuableFixture({ authority, prepareDatabase: addKitReviews })
    try {
      assert.equal((await r.request(`/v1/valuable-units/${r.unit.id}/release`, 'POST', { requestId: randomUUID(), holdId: 1, expectedRevision: 0, decision: 'as-is', reason: 'Forged', condition: 'Forged' })).status, 403, 'unconfigured or mismatched identity cannot grant review powers')
    } finally { await r.cleanup() }
  }
})

test('ordinary verified staff append reasoned versioned corrections without changing original checks holds or reviewer capabilities', { timeout: 120000 }, async () => {
  const r = await heldFixture()
  try {
    const input = r.correction()
    assert.equal((await r.request(r.root + '/corrections', 'POST', { ...input, reason: ' ' }, 1)).status, 400, 'reasonless correction must be refused')
    const response = await fetch(`${r.service.url}${r.root}/corrections`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
    assert.equal(response.status, 401, 'anonymous correction must be refused')
    const first = await r.save<ValuableUnit>(r.root + '/corrections', 'POST', { ...input, entryActor: 'forged actor', entryTime: '1999-01-01T00:00:00Z', release: true }, 1)
    assert.equal(first.corrections.length, 1, 'any verified staff member may append a reasoned correction')
    assert.equal(first.corrections[0].entryActor, r.staff.email, 'correction actor cannot be supplied by the caller')
    assert.notEqual(first.corrections[0].entryTime, '1999-01-01T00:00:00Z', 'correction Entry Time cannot be forged')
    assert.equal(first.checks.at(-1)?.answers.find((a) => a.component === 'Battery')?.status, 'missing', 'original missing battery answer remains independently visible after correction')
    assert.equal(first.history.corrections.length, 0, 'kit correction must not replace equipment movement correction history')
    assert.deepEqual(first.checks, r.held.checks, 'correction must retain all original photos answers versions and exceptions')
    assert.deepEqual(first.holds, r.held.holds, 'correction must never implicitly clear a hold')
    const replay = await r.save<ValuableUnit>(r.root + '/corrections', 'POST', input, 1)
    assert.deepEqual(replay.corrections, first.corrections, 'identical correction retry appends once')
    assert.equal((await r.request(r.root + '/corrections', 'POST', { ...input, condition: 'Changed intent' }, 1)).status, 409, 'changed intent cannot reuse a correction request')
    assert.equal((await r.request(r.root + '/corrections', 'POST', { ...input, requestId: randomUUID() }, 1)).status, 409, 'stale correction version cannot overwrite another append')
    const second = await r.save<ValuableUnit>(r.root + '/corrections', 'POST', { ...input, requestId: randomUUID(), expectedVersion: 1, condition: 'Later inspection confirmed motor usable' }, 1)
    assert.deepEqual(second.corrections.map((c) => c.version), [1, 2], 'all correction versions remain accessible')
    assert.equal((await r.request(r.root + '/release', 'POST', r.release())).status, 409, 'new correction requires explicit fresh review before release')
    assert.equal((await r.request(r.root + '/release', 'POST', r.release(), 1)).status, 403, 'correction permission cannot grant release authority')
    assert.equal((await r.request('/v1/kit-reviewers', 'POST', { requestId: randomUUID(), subject: r.staff.id, designated: true, reason: 'Self elevation' }, 1)).status, 403, 'correction permission cannot grant appointment authority')
    assert.equal((await r.request('/v1/item-units/move', 'POST', r.move(r.q.id, r.movement({ expectedRevision: 2, eventDate: '2026-11-03' })), 1)).status, 409, 'appended corrections cannot bypass held alternate reassignment')
  } finally { await r.cleanup() }
})

for (const kind of ['release', 'corrections'] as const) test(`${kind} late database fault rolls back public state then concurrent identical retry commits one immutable event`, { timeout: 120000 }, async () => {
  const r = await heldFixture()
  try {
    const table = kind === 'release' ? 'kit_release_events' : 'kit_corrections'
    const input = kind === 'release' ? r.release() : r.correction()
    const who = kind === 'release' ? 0 : 1
    const before = await r.state()
    await r.database.db.exec(`CREATE SEQUENCE review_fault_seen;
      CREATE FUNCTION fail_review_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      PERFORM nextval('review_fault_seen'); RAISE EXCEPTION 'Qualified immutable event failure'; END $$;
      CREATE TRIGGER fail_review_insert AFTER INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION fail_review_insert();`)
    assert.equal((await r.request(r.root + '/' + kind, 'POST', input, who)).status, 503, 'real late database failure must not report success')
    assert.equal((await r.database.db.queryOne('SELECT is_called FROM review_fault_seen'))?.is_called, true, 'fault must follow the real event insert')
    assert.deepEqual(await r.state(), before, 'late failure must roll back the entire public review state')
    await r.database.db.exec(`DROP TRIGGER fail_review_insert ON ${table}`)
    const replies = await Promise.all([r.request(r.root + '/' + kind, 'POST', input, who), r.request(r.root + '/' + kind, 'POST', input, who)])
    assert.deepEqual(replies.map((p) => p.status), [200,200], 'identical concurrent review requests must both succeed')
    const current = await r.state()
    assert.equal(kind === 'release' ? current.releases.length : current.corrections.length, 1, 'concurrent retry must append one logical event')
    await assert.rejects(r.database.db.exec(`DELETE FROM ${table}`), /immutable/, 'review events must be permanently immutable')
  } finally { await r.cleanup() }
})
