import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'

test('private kit tables sequences restrictive policies and immutable audit survive restart upgrade', { timeout: 120000 }, async () => {
  const r = await valuableFixture()
  try {
    const root = `/v1/valuable-units/${r.unit.id}`
    await r.save(root + '/checklist', 'POST', { expectedVersion: 0, components: ['Motor'] })
    await r.save('/v1/kit-reviewers', 'POST', { requestId: r.movement().requestId, subject: r.reviewer.id, designated: true, reason: 'Kit audit' })
    await r.save(root + '/move', 'POST', { movement: r.movement(), toProjectId: r.p.id, check: { checklistVersion: 1, photoRefs: [], overviewConfirmed: false, answers: [], exceptionReason: 'Reviewer approves missing evidence' } })
    await r.save('/v1/item-units/move', 'POST', r.move(null, r.movement({ expectedRevision: 1, fromProjectId: r.p.id, eventDate: '2026-11-02' })))
    const before = await r.save<ValuableUnit[]>('/v1/valuable-units', 'GET')
    await upgradePostgresDatabase(r.database.db)
    assert.deepEqual(await r.save('/v1/valuable-units', 'GET'), before, 'restart upgrade preserves immutable checks and holds without replay')
    await r.database.db.exec(`GRANT USAGE ON SCHEMA "${r.database.schema}" TO anon, authenticated;
      CREATE TABLE kit_acl_control(value INTEGER); INSERT INTO kit_acl_control VALUES (1);
      GRANT SELECT ON kit_acl_control TO anon, authenticated;`)
    const tables = ['kit_authority_principals', 'kit_reviewer_events', 'kit_account_actions', 'kit_checklist_versions', 'kit_checks', 'kit_check_photos', 'kit_holds']
    for (const table of tables) {
      const row = await r.database.db.queryOne('SELECT relrowsecurity FROM pg_class WHERE oid = ?::regclass', [table])
      assert.equal(row?.relrowsecurity, true, 'kit tables require deliberate private RLS')
      await assert.rejects(r.database.db.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE authenticated')
        assert.equal((await tx.queryOne('SELECT value FROM kit_acl_control'))?.value, 1, 'client role positive control must be actionable')
        await tx.query(`SELECT * FROM ${table}`)
      }), /permission denied/, 'private kit ACL rejects direct client reads')
      await r.database.db.exec(`GRANT SELECT ON ${table} TO anon, authenticated;
        CREATE POLICY owned_permissive_kit ON ${table} FOR SELECT TO anon, authenticated USING (true);`)
      await r.database.db.transaction(async (tx) => {
        await tx.exec('SET LOCAL ROLE authenticated')
        assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows, [], 'restrictive kit policy denies despite a permissive policy and grant')
      })
    }
    for (const sequence of ['kit_reviewer_events_id_seq', 'kit_holds_id_seq']) {
      const acl = await r.database.db.queryOne("SELECT has_sequence_privilege('authenticated', ?, 'USAGE') AS allowed", [sequence])
      assert.equal(acl?.allowed, false, 'private kit sequences reject direct client allocation')
    }
    for (const table of ['kit_authority_principals', 'kit_reviewer_events', 'kit_checklist_versions', 'kit_checks', 'kit_holds']) {
      await assert.rejects(r.database.db.query(`DELETE FROM ${table}`), /immutable/, 'completed kit records cannot be erased by trusted cleanup')
    }
    await assert.rejects(r.database.db.query("UPDATE kit_checks SET payload = '{}'::jsonb"), /immutable/, 'completed kit checks cannot be overwritten')
  } finally { await r.cleanup() }
})
