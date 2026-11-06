import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from '../support/database'
import { migrations } from '../../src/main/db/migrations'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import type { DatabaseAdapter } from '../../src/main/db/adapter'

async function asRole(db: DatabaseAdapter, role: 'anon' | 'authenticated', sql: string) {
 return db.transaction(async (tx) => { await tx.exec(`SET LOCAL ROLE ${role}`); return tx.query(sql) })
}

test('upgrade removes inherited public grants and denies direct inventory access to client roles', { timeout: 90_000 }, async () => {
 const owned=await createTestDatabase()
 try {
  // Released pre-09 fixture, including legacy permissive table grants, only in this owned schema.
  await owned.db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT NOW())')
  for(const migration of migrations.filter((m)=>m.version>=2&&m.version<6)) {
   await migration.up(owned.db)
   await owned.db.query('INSERT INTO schema_migrations(version,name) VALUES (?,?)',[migration.version,migration.name])
  }
  await owned.db.exec(`GRANT USAGE ON SCHEMA ${owned.schema} TO anon, authenticated; GRANT ALL ON ALL TABLES IN SCHEMA ${owned.schema} TO PUBLIC, anon, authenticated; GRANT ALL ON ALL SEQUENCES IN SCHEMA ${owned.schema} TO PUBLIC, anon, authenticated`)
  await owned.db.exec('CREATE POLICY old_public_access ON items FOR ALL TO PUBLIC USING (true) WITH CHECK (true)')
  await owned.db.query("INSERT INTO items(category,name,initial_stock) VALUES ('Test','Protected policy fixture',0)")
  for(const role of ['anon','authenticated'] as const) assert.equal((await asRole(owned.db,role,'SELECT name FROM items')).rows[0].name,'Protected policy fixture','positive control must reach a real existing row under client role')
  await upgradePostgresDatabase(owned.db)
  const protectedTables=['schema_migrations','items','projects','item_units','item_unit_photos','transfers','handovers','handover_items','photo_log','photo_object_deletions','vehicles','vehicle_movements','vehicle_movement_corrections','item_unit_movements','item_unit_movement_corrections','unit_operation_requests']
  for(const table of protectedTables) {
   assert.ok(await owned.db.queryOne('SELECT tablename FROM pg_tables WHERE schemaname=current_schema() AND tablename=?',[table]),`protected table must really exist: ${table}`)
   for(const role of ['anon','authenticated'] as const) await assert.rejects(()=>asRole(owned.db,role,`SELECT * FROM ${table}`),/permission denied/,`${role} direct read must be denied after upgrade for ${table}`)
  }
  for(const role of ['anon','authenticated'] as const) {
   await assert.rejects(()=>asRole(owned.db,role,"SELECT nextval('items_id_seq')"),/permission denied/,`${role} direct sequence access must be denied after upgrade`)
   await assert.rejects(()=>asRole(owned.db,role,'SELECT name FROM items'),/permission denied/,`${role} direct read must be denied after upgrade`)
   await assert.rejects(()=>asRole(owned.db,role,"INSERT INTO items(category,name,initial_stock) VALUES ('Test','Bypass',0)"),/permission denied/,`${role} direct write must be denied after upgrade`)
  }
  assert.equal((await owned.db.query('SELECT name FROM items')).rows[0].name,'Protected policy fixture','trusted role retains positive read')
  // Independently exercise RLS even if a later operator accidentally grants DML.
  await owned.db.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON items TO anon, authenticated')
  for(const role of ['anon','authenticated'] as const) {
   assert.deepEqual((await asRole(owned.db,role,'SELECT name FROM items')).rows,[],`${role} RLS must hide the existing row even with table grants`)
   assert.equal((await asRole(owned.db,role,"UPDATE items SET name='Bypass' RETURNING id")).rows.length,0)
   assert.equal((await asRole(owned.db,role,'DELETE FROM items RETURNING id')).rows.length,0)
   await assert.rejects(()=>asRole(owned.db,role,"INSERT INTO items(id,category,name,initial_stock) VALUES (99999,'Test','Bypass',0)"),/row-level security/)
  }
  assert.equal((await owned.db.query('SELECT name FROM items')).rows[0].name,'Protected policy fixture')
 } finally {await owned.cleanup()}
})

test('public keys and signed-in clients cannot bypass service authorization for existing stored evidence', { timeout: 120_000 }, async () => {
 const { loadTestEnvironment }=await import('../support/environment')
 const { createTestAccount, signInTestAccount }=await import('../support/authAccount')
 const { startTestService }=await import('../support/service')
 const values=loadTestEnvironment()
 const owned=await createTestDatabase()
 let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
 let service: Awaited<ReturnType<typeof startTestService>> | undefined
 try {
  await upgradePostgresDatabase(owned.db)
  service=await startTestService(owned.db)
  account=await createTestAccount()
  const session=await signInTestAccount(account.email,account.password)
  const headers={Authorization:`Bearer ${session.token}`,'Content-Type':'application/json'}
  const png='iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
  const uploaded=await fetch(`${service.url}/v1/photos`,{method:'POST',headers,body:JSON.stringify({extension:'.png',dataBase64:png})})
  assert.equal(uploaded.status,201,'authorized positive control must persist a real private object')
  const {reference}=await uploaded.json() as {reference:string}
  const read=async()=>{
   const response=await fetch(`${service!.url}/v1/photos/${reference}`,{headers})
   assert.equal(response.status,200,'trusted authenticated positive control must read existing object')
   return response.json()
  }
  const before=await read()
  assert.ok(JSON.stringify(before).includes(png),'positive control must contain actual original image bytes')
  for(const bearer of [undefined,session.token]) {
   const clientHeaders: Record<string,string>={apikey:values.VITE_SUPABASE_ANON_KEY,...(bearer?{Authorization:`Bearer ${bearer}`}:{})}
   const direct=await fetch(`${values.SUPABASE_URL}/storage/v1/object/authenticated/photos/${reference}`,{headers:clientHeaders})
   assert.equal(direct.ok,false,'direct client must not read an existing private object')
   const publicly=await fetch(`${values.SUPABASE_URL}/storage/v1/object/public/photos/${reference}`,{headers:clientHeaders})
   assert.equal(publicly.ok,false,'public-object URL must not expose existing evidence')
   const list=await fetch(`${values.SUPABASE_URL}/storage/v1/object/list/photos`,{method:'POST',headers:{...clientHeaders,'Content-Type':'application/json'},body:JSON.stringify({prefix:reference,limit:1})})
   assert.equal(list.ok&&JSON.stringify(await list.json()).includes(reference),false,'client listing must not reveal the existing owned reference')
   const replace=await fetch(`${values.SUPABASE_URL}/storage/v1/object/photos/${reference}`,{method:'POST',headers:{...clientHeaders,'Content-Type':'image/png','x-upsert':'true'},body:Buffer.from(png,'base64')})
   assert.equal(replace.ok,false,'direct public-key upload/upsert must be denied')
   const remove=await fetch(`${values.SUPABASE_URL}/storage/v1/object/photos/${reference}`,{method:'DELETE',headers:clientHeaders})
   assert.equal(remove.ok,false,'direct public-key deletion must be denied')
   assert.deepEqual(await read(),before,'existing evidence must survive direct-client attempts')
  }
  for(const path of ['/v1/items',`/v1/photos/${reference}`,'/v1/users']) {
   const response=await fetch(`${service.url}${path}`,{headers:{apikey:values.VITE_SUPABASE_ANON_KEY}})
   assert.equal(response.status,401,'public key alone must never authorize service access')
  }
 } finally {try {await service?.cleanup()} finally {try {await account?.cleanup()} finally {await owned.cleanup()}}}
})


test('unit history tables and sequences deny client ACLs and restrictive policies survive permissive grants on existing rows', { timeout: 120_000 }, async () => {
 const { unitStayFixture } = await import('../support/unitStays')
 const f = await unitStayFixture(undefined, async (db) => {
  const schema = String((await db.queryOne('SELECT current_schema() AS schema'))!.schema)
  assert.match(schema, /^diginext_test_[a-f0-9]{32}$/)
  // Unsafe defaults are scoped to this owned schema, never the shared tenant.
  await db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON TABLES TO PUBLIC, anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON SEQUENCES TO PUBLIC, anon, authenticated`)
 })
 try {
  const original = (await f.history()).movements[0]
  await f.json(`${f.path}/corrections`, 'POST', { requestId: f.event(1, null, '2026-11-01').requestId, expectedRevision: 1, movementId: original.id,
    replacement: { ...original, eventDate: '2026-11-01' }, reason: 'Owned policy fixture correction' })
  await f.database.db.exec(`GRANT USAGE ON SCHEMA ${f.database.schema} TO anon, authenticated`)
  for (const table of ['item_unit_movements', 'item_unit_movement_corrections', 'unit_operation_requests']) {
   const existing = (await f.database.db.queryOne(`SELECT to_jsonb(t) AS value FROM ${table} t LIMIT 1`))!.value as Record<string, unknown>
   assert.ok(existing, `trusted positive fixture must exist in ${table}`)
   const rollback = new Error('rollback positive role control')
   await assert.rejects(f.database.db.transaction(async (tx) => {
    await tx.exec(`ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY; GRANT SELECT ON ${table} TO anon, authenticated`)
    for (const role of ['anon','authenticated'] as const) {
     assert.ok((await asRole(tx, role, `SELECT * FROM ${table}`)).rows.length > 0, `${role} positive control must reach actual existing ${table} rows`)
    }
    throw rollback
   }), (error) => error === rollback)
   for (const role of ['anon','authenticated'] as const) await assert.rejects(() => asRole(f.database.db, role, `SELECT * FROM ${table}`), /permission denied/, `${role} new history table ACL must deny direct read: ${table}`)
   await f.database.db.exec(`GRANT SELECT,INSERT,UPDATE,DELETE ON ${table} TO anon,authenticated;
     CREATE POLICY owned_permissive_control ON ${table} FOR ALL TO PUBLIC USING (true) WITH CHECK (true)`)
   for (const role of ['anon','authenticated'] as const) {
    assert.deepEqual((await asRole(f.database.db,role,`SELECT * FROM ${table}`)).rows,[], `${role} restrictive history policy must hide existing rows despite permissive grants: ${table}`)
    assert.equal((await asRole(f.database.db,role,`UPDATE ${table} SET request_id = request_id RETURNING request_id`)).rows.length,0)
    assert.equal((await asRole(f.database.db,role,`DELETE FROM ${table} RETURNING request_id`)).rows.length,0)
    const inserted = { ...existing, request_id: `owned-policy-${role}-${table}`, ...('id' in existing ? { id: Number(existing.id) + 1_000_000 } : {}) }
    await assert.rejects(() => f.database.db.transaction(async (tx) => {
      await tx.exec(`SET LOCAL ROLE ${role}`)
      return tx.query(`INSERT INTO ${table} OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_record(NULL::${table}, ?::jsonb)`, [JSON.stringify(inserted)])
    }), /row-level security/, `${role} restrictive history policy must reject actual insert: ${table}`)
   }
   assert.ok((await f.database.db.query(`SELECT * FROM ${table}`)).rows.length > 0, 'trusted role must retain the original rows')
  }
  for (const sequence of ['item_unit_movements_id_seq','item_unit_movement_corrections_id_seq']) {
   assert.equal(typeof (await f.database.db.queryOne('SELECT to_regclass(?) AS name',[`${f.database.schema}.${sequence}`]))?.name, 'string', 'protected sequence must really exist')
   for (const role of ['anon','authenticated'] as const) await assert.rejects(() => asRole(f.database.db,role,`SELECT nextval('${sequence}')`), /permission denied/, `${role} history sequence ACL must deny direct nextval`)
  }
 } finally { await f.cleanup() }
})
