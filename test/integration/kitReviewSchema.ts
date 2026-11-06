import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { migrations } from '../../src/main/db/migrations'

test('ordered1 through14 rolls back late14 and retries with private review ACL RLS immutable events', {timeout:120000},async()=>{
  const r=await createTestDatabase()
  const tables=['kit_release_events','kit_release_photos','kit_corrections','kit_correction_photos']
  try{
    await r.db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT NOW())')
    for(const migration of migrations.filter(m=>m.version>=2&&m.version<=13)){
      await migration.up(r.db)
      await r.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)',[migration.version,migration.name])
    }
    await r.db.exec("INSERT INTO vehicles(registration_number,vehicle_type,owner) VALUES ('LEGACY22','Van','Preserved13 owner')")
    const before=await r.db.query('SELECT version FROM schema_migrations ORDER BY version')
    assert.deepEqual(before.rows.map(v=>Number(v.version)),[2,3,4,5,6,7,8,9,10,11,12,13],'actual released13 ledger precedes14')
    await r.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA "${r.schema}" GRANT ALL ON TABLES TO anon, authenticated; ALTER TABLE schema_migrations ADD CONSTRAINT controlled14 CHECK(version<=13)`)
    await assert.rejects(()=>upgradePostgresDatabase(r.db),/controlled14/,'real late14 ledger failure must roll back all14 DDL')
    for(const table of tables)assert.equal((await r.db.queryOne("SELECT to_regclass(current_schema() || ?) AS name",['.'+table]))?.name,null,'failed ordered14 leaves no partial review table')
    assert.deepEqual((await r.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows,before.rows,'failed14 preserves actual released1-13 ledger')
    await r.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT controlled14')
    await upgradePostgresDatabase(r.db);await upgradePostgresDatabase(r.db)
    assert.deepEqual(migrations.map(m=>m.version),[1,2,3,4,5,6,7,8,9,10,11,12,13,14],'actual source order includes14 after13')
    assert.deepEqual((await r.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(v=>Number(v.version)),[2,3,4,5,6,7,8,9,10,11,12,13,14],'retry and restart apply actual ordered14 exactly once')
    assert.equal((await r.db.queryOne("SELECT owner FROM vehicles WHERE registration_number='LEGACY22'"))?.owner,'Preserved13 owner','ordered14 preserves earlier facts')
    for(const table of tables){
      const row=await r.db.queryOne(`SELECT relrowsecurity, has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS anon_grant,has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS staff_grant FROM pg_class WHERE oid=to_regclass(current_schema() || ?)` ,['.'+table])
      assert.equal(row?.relrowsecurity,true,'new review table requires explicit RLS')
      assert.equal(row?.anon_grant,false,'new review table revokes every anonymous grant')
      assert.equal(row?.staff_grant,false,'new review table revokes every distributed staff grant')
    }
    for(const sequence of ['kit_release_events_id_seq','kit_corrections_id_seq']){
      const row=await r.db.queryOne("SELECT has_sequence_privilege('anon',to_regclass(current_schema() || ?),'USAGE,SELECT,UPDATE') AS a,has_sequence_privilege('authenticated',to_regclass(current_schema() || ?),'USAGE,SELECT,UPDATE') AS b",['.'+sequence,'.'+sequence])
      assert.equal(row?.a,false,'review sequence must be private');assert.equal(row?.b,false,'review sequence must be private')
    }
  }finally{await r.cleanup()}
})
