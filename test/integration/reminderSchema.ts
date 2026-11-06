import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { createTestDatabase } from '../support/database'
import { reminderFixture, insuranceInput } from '../support/reminders'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { migrations } from '../../src/main/db/migrations'
import type { Vehicle } from '../../src/shared/ipc'

test('ordered1 through14 upgrade rolls back late13 entirely and retries without changing released history',{timeout:120000},async()=>{
  const d=await createTestDatabase()
  try{
    assert.deepEqual(migrations.map(m=>m.version),[1,2,3,4,5,6,7,8,9,10,11,12,13,14],'actual source migrations are ordered1 through14')
    await d.db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT NOW())')
    for(const m of migrations.filter(m=>m.version>=2&&m.version<=12)){await m.up(d.db);await d.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)',[m.version,m.name])}
    await d.db.exec("INSERT INTO vehicles(registration_number,vehicle_type,owner) VALUES ('LEGACY30','Van','Preserved owner'); ALTER TABLE schema_migrations ADD CONSTRAINT controlled13 CHECK (version <= 12);")
    await assert.rejects(()=>upgradePostgresDatabase(d.db),/controlled13/,'late migration failure rolls back all new tables and functions')
    assert.equal((await d.db.queryOne("SELECT to_regclass('vehicle_deadline_records') AS name"))?.name,null)
    assert.equal((await d.db.queryOne("SELECT to_regclass('reminder_protected_owners') AS name"))?.name,null)
    await d.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT controlled13')
    await upgradePostgresDatabase(d.db);await upgradePostgresDatabase(d.db)
    assert.deepEqual((await d.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r=>Number(r.version)),[2,3,4,5,6,7,8,9,10,11,12,13,14],'real PostgreSQL ledger reconciles historical1 at2 then applies every checked migration through14')
    assert.equal((await d.db.queryOne("SELECT owner FROM vehicles WHERE registration_number='LEGACY30'"))?.owner,'Preserved owner','ordered upgrade preserves earlier vehicle facts')
  }finally{await d.cleanup()}
})

test('reminder tables deliberate ACL RLS restrictive policies sequence and immutable history',{timeout:240000},async()=>{
  const r=await reminderFixture()
  try{
    const v=await r.create<Vehicle>('/v1/vehicles',{registrationNumber:'PRIVATE30',vehicleType:'Van',owner:'Diginext'})
    await r.create(`/v1/vehicles/${v.id}/deadlines`,insuranceInput())
    await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:r.staff.id,active:true})
    assert.equal((await r.request(`/v1/users/${r.ordinary.id}/password`,'PATCH',{password:'Schema-positive-control-30!'})).status,200)
    for(const table of ['reminder_authority_guard','reminder_protected_owners','reminder_maintainers','reminder_authority_events','reminder_account_lifecycle','vehicle_deadline_records']){
      assert.ok((await r.database.db.query(`SELECT * FROM ${table}`)).rowCount>0,'restrictive policy has a populated positive control')
      assert.equal((await r.database.db.queryOne('SELECT relrowsecurity AS enabled FROM pg_class WHERE oid=?::regclass',[table]))?.enabled,true,'every reminder table enables RLS')
      for(const role of ['anon','authenticated'])assert.equal((await r.database.db.queryOne("SELECT has_table_privilege(?,?,'SELECT,INSERT,UPDATE,DELETE') AS allowed",[role,`${r.database.schema}.${table}`]))?.allowed,false,'direct clients have no reminder table privileges')
      await r.database.db.exec(`GRANT USAGE ON SCHEMA ${r.database.schema} TO anon; GRANT SELECT ON ${table} TO anon; CREATE POLICY accidental_read ON ${table} FOR SELECT TO anon USING (true);`)
      await r.database.db.transaction(async tx=>{await tx.exec('SET LOCAL ROLE anon');assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows,[],'restrictive policy still denies accidentally granted client reads')})
    }
    for(const role of ['anon','authenticated'])assert.equal((await r.database.db.queryOne("SELECT has_sequence_privilege(?,?,'USAGE,SELECT,UPDATE') AS allowed",[role,`${r.database.schema}.vehicle_deadline_records_id_seq`]))?.allowed,false,'deadline sequence is private')
    await assert.rejects(()=>r.database.db.exec("UPDATE vehicle_deadline_records SET reason='Silent rewrite'"),/immutable/,'deadline originals and prior versions cannot be rewritten')
    await assert.rejects(()=>r.database.db.exec('DELETE FROM reminder_authority_events'),/immutable/,'designation history cannot be erased')
  }finally{await r.cleanup()}
})
