import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

test('standalone unreleased14 has private ACL RLS immutable events and real transactional DDL rollback over actual1-12', {timeout:90000},async()=>{
  const r=await createTestDatabase()
  const tables=['kit_release_events','kit_release_photos','kit_corrections','kit_correction_photos']
  try{
    await upgradePostgresDatabase(r.db)
    const before=await r.db.query('SELECT version FROM schema_migrations ORDER BY version')
    assert.deepEqual(before.rows.map(v=>Number(v.version)),[2,3,4,5,6,7,8,9,10,11,12],'preliminary check uses actual released ledger only, without dummy13')
    await r.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA "${r.schema}" GRANT ALL ON TABLES TO anon, authenticated; CREATE TABLE kit_correction_photos(collision BOOLEAN)`)
    await assert.rejects(r.db.transaction(addKitReviews),/already exists/,'real late14 collision must roll back all earlier14 DDL')
    assert.equal((await r.db.queryOne("SELECT to_regclass(current_schema() || '.kit_release_events') AS table_name"))?.table_name,null,'failed preliminary14 leaves no partial release table')
    assert.deepEqual((await r.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows,before.rows,'standalone14 must not register a released ledger gap')
    await r.db.exec('DROP TABLE kit_correction_photos')
    await r.db.transaction(addKitReviews)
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
