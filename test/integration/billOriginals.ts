import { originalPdf } from '../support/billOriginals'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { maintenanceFixture, billInput } from '../support/maintenance'
import type { MaintenanceHistory, Vehicle, Project, BillOriginalContent } from '../../src/shared/ipc'
import { loadTestEnvironment } from '../support/environment'
const pdf = originalPdf
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
const upload = (bytes = pdf, extension = '.pdf') => ({ extension, dataBase64: bytes.toString('base64') })
const van = { registrationNumber: 'HTTP18', vehicleType: 'Van', owner: 'Diginext' }
async function bill(r: Awaited<ReturnType<typeof maintenanceFixture>>) {
  const v = await r.create<Vehicle>('/v1/vehicles', van)
  const h = await r.create<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`, billInput())
  return { v, h, path: `/v1/vehicles/${v.id}/maintenance/${h.bills[0].id}/original` }
}

test('original HTTP preserves optional PDF image bytes and immutable ownership through moves and corrections', { timeout: 120000 }, async () => {
 const r = await maintenanceFixture()
 try {
  const {v,h,path} = await bill(r)
  assert.equal(await r.read(path), null, 'valid bill must exist without an original')
  const before = await r.read(`/v1/vehicles/${v.id}/maintenance`)
  assert.equal((await r.request(path,'POST',upload())).status,201)
  const initialRead=await r.request(path);assert.equal(initialRead.status,200,'committed original must survive owned cleanup')
  const concurrent = await Promise.all([r.request(path,'POST',upload()),r.request(path,'POST',upload())])
  assert.deepEqual(concurrent.map(x=>x.status),[201,201], 'original concurrent retries must succeed once')
  const reopened=await r.request(path);assert.equal(reopened.status,200,'committed original must survive owned cleanup')
  const original = await reopened.json() as BillOriginalContent
  assert.equal(original.dataBase64,pdf.toString('base64'),'PDF original must preserve exact bytes')
  assert.equal(original.entryActor,r.account.email,'original actor must be independently authenticated')
  assert.ok(Date.parse(original.entryTime))
  assert.equal((await r.request(path,'POST',upload(Buffer.from('%PDF-1.4\nreplacement')))).status,409,'original cannot be silently replaced')
  const p = await r.create<Project>('/v1/projects',{name:'Original context',location:null,updatedBy:null,lastUpdatedDate:null})
  for (const [revision,from,to,date] of [[0,null,p.id,'2025-01-01'],[1,p.id,null,'2025-01-02']] as const) assert.equal((await r.request(`/v1/vehicles/${v.id}/movements`,'POST',{requestId:randomUUID(),expectedRevision:revision,fromProjectId:from,toProjectId:to,eventDate:date,eventOrder:1,odometerKm:'100',assignedBy:{kind:'name',name:'Staff'},reason:''})).status,200)
  const edits = await r.create<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance/${h.bills[0].id}/edits`,{...billInput({description:'Corrected',invoiceTotal:'750'}),expectedRevision:0,reason:'Invoice checked'})
  assert.equal(edits.lifetimeTotal,'750.00')
  assert.equal(edits.bills[0].original.description,'Service')
  assert.deepEqual(await r.read(path),original,'moves and invoice correction must retain original bytes and audit')
  const imageBill = await r.create<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`,billInput({description:'Image'}))
  const imagePath = `/v1/vehicles/${v.id}/maintenance/${imageBill.bills.at(-1)!.id}/original`
  assert.equal((await r.request(imagePath,'POST',upload(png,'.png'))).status,201)
  assert.equal((await r.read<BillOriginalContent>(imagePath)).dataBase64,png.toString('base64'),'image original must never be recompressed')
  assert.ok(before)
 } finally { await r.cleanup() }
})

test('original HTTP rejects untrusted content references oversize and unauthorized object access', { timeout: 120000 }, async () => {
 const r = await maintenanceFixture()
 try {
  const {v,h,path} = await bill(r)
  for (const input of [{...upload(),reference:'../../private.pdf'},upload(pdf,'.exe'),upload(pdf,'.png'),{extension:'.pdf',dataBase64:'???'}]) assert.equal((await r.request(path,'POST',input)).status,415,'unsupported or untrusted original must be rejected')
  assert.equal((await r.request(path,'POST',upload(Buffer.alloc(8*1024*1024+1)))).status,413,'oversize original must be refused')
  const [header,payload] = r.session.token.split('.')
  for (const auth of ['', 'Bearer invalid',`Bearer ${header}.${payload}.forged`]) for (const method of ['GET','POST']) assert.equal((await r.request(path,method,method==='POST'?upload():undefined,auth)).status,401,'original HTTP requires independent authentication')
  const v2 = await r.create<Vehicle>('/v1/vehicles',{...van,registrationNumber:'OTHER18'})
  for (const method of ['GET','POST']) assert.equal((await r.request(`/v1/vehicles/${v2.id}/maintenance/${h.bills[0].id}/original`,method,method==='POST'?upload():undefined)).status,404,'bill original must be vehicle owned')
  await r.create(path,upload(png,'.png'))
  const row = await r.database.db.queryOne('SELECT reference FROM bill_originals WHERE bill_id = ?',[h.bills[0].id])
  const ref = String(row!.reference)
  assert.equal(await r.read('/v1/photos/'+ref),null,'generic photo reads cannot expose bill originals')
  await r.request('/v1/photos/'+ref,'DELETE')
  assert.equal((await r.read<BillOriginalContent>(path)).dataBase64,png.toString('base64'),'generic photo cleanup cannot delete a bill original')
  const values=loadTestEnvironment(), publicClient=createClient(values.SUPABASE_URL,values.VITE_SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const publicRead=await publicClient.storage.from('photos').download(ref)
  assert.ok(publicRead.error,'private original must deny public storage download')
  const staffRead=await fetch(`${values.SUPABASE_URL}/storage/v1/object/authenticated/photos/${ref}`,{headers:{apikey:values.VITE_SUPABASE_ANON_KEY,Authorization:`Bearer ${r.session.token}`}})
  assert.equal(staffRead.ok,false,'private original must deny staff direct storage download')
  assert.equal((await r.read<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`)).bills.length,1)
 } finally { await r.cleanup() }
})

test('original HTTP real provider upload read and DB rollback failures remain retryable with bounded cleanup', { timeout: 150000 }, async () => {
 let fail: 'upload'|'read'|'cleanup'|'' = ''
 const providerFetch: typeof fetch = (input,init) => {
  const url=String(input instanceof Request?input.url:input)
  const method=init?.method??'GET'
  if ((fail==='upload'&&method==='POST'&&url.includes('/object/photos/bill-original-')) || (fail==='read'&&method==='GET'&&url.includes('/object/photos/bill-original-')) || (fail==='cleanup'&&method==='DELETE'&&url.endsWith('/object/photos'))) {
   const headers=new Headers(init?.headers);headers.set('Authorization','Bearer deliberately-invalid-original-test');headers.set('apikey','deliberately-invalid-original-test');return fetch(input,{...init,headers})
  }
  return fetch(input,init)
 }
 const r=await maintenanceFixture({storageFetch:providerFetch})
 try {
  const {h,path}=await bill(r)
  fail='upload';assert.equal((await r.request(path,'POST',upload())).status,503,'provider upload rejection cannot report saved original')
  fail='';assert.equal(await r.read(path),null,'failed upload must leave bill without evidence')
  await r.database.db.exec("ALTER TABLE bill_originals ADD CONSTRAINT controlled_original CHECK (byte_length = 1)")
  assert.equal((await r.request(path,'POST',upload())).status,503,'DB metadata failure must not claim saved original')
  assert.equal(await r.read(path),null)
  assert.equal((await r.database.db.query('SELECT * FROM bill_original_cleanup')).rows.length,0,'confirmed owned cleanup must clear exact intents')
  fail='cleanup';assert.equal((await r.request(path,'POST',upload())).status,503)
  assert.equal((await r.database.db.query('SELECT * FROM bill_original_cleanup')).rows.length,1,'failed cleanup must retain recovery intent rather than claim orphan removed')
  fail='';await r.database.db.exec('ALTER TABLE bill_originals DROP CONSTRAINT controlled_original')
  await r.database.db.exec("UPDATE bill_original_cleanup SET created_at = CURRENT_TIMESTAMP - INTERVAL '2 hours'")
  assert.equal((await r.request(path,'POST',upload())).status,201,'retry must attach exact original after failure')
  assert.equal((await r.database.db.query('SELECT * FROM bill_original_cleanup')).rows.length,0,'bounded retry cleanup must resolve owned stale intent')
  fail='read';const deniedRead=await r.request(path);assert.equal(deniedRead.status,409,'provider read rejection must remain an explicit failure');assert.match((await deniedRead.json()).error,/could not be read intact/)
  fail='';assert.equal((await r.read<BillOriginalContent>(path)).dataBase64,pdf.toString('base64'))
  const ref=String((await r.database.db.queryOne('SELECT reference FROM bill_originals WHERE bill_id = ?',[h.bills[0].id]))!.reference)
  const values=loadTestEnvironment(),admin=createClient(values.SUPABASE_URL,values.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const corrupt=Buffer.from(pdf);corrupt[corrupt.length-1]^=1
  assert.equal((await admin.storage.from('photos').upload(ref,corrupt,{upsert:true,contentType:'application/pdf'})).error,null)
  assert.equal((await r.request(path)).status,409,'corrupt original bytes must not be returned as intact evidence')
  assert.equal((await admin.storage.from('photos').upload(ref,pdf,{upsert:true,contentType:'application/pdf'})).error,null)
  await assert.rejects(()=>r.database.db.exec("UPDATE bill_originals SET sha256 = repeat('0',64)"),/immutable/,'original metadata must reject silent rewrite')
  assert.ok(h.bills[0].id)
 } finally { fail='';await r.cleanup() }
})

test('migration10 upgrades released9 transactionally with private original ACL RLS and sequence controls', { timeout: 90000 }, async () => {
 const {createTestDatabase}=await import('../support/database'),{migrations}=await import('../../src/main/db/migrations'),{upgradePostgresDatabase}=await import('../../src/main/db/migrations/runPostgres')
 const d=await createTestDatabase()
 try {
  await d.db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL)')
  for(const m of migrations.filter(m=>m.version>=2&&m.version<=9)){await m.up(d.db);await d.db.query('INSERT INTO schema_migrations VALUES (?,?)',[m.version,m.name])}
  await d.db.exec(`ALTER DEFAULT PRIVILEGES IN SCHEMA ${d.schema} GRANT ALL ON TABLES TO anon,authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA ${d.schema} GRANT ALL ON SEQUENCES TO anon,authenticated; ALTER TABLE schema_migrations ADD CONSTRAINT reject10 CHECK(version<=9)`)
  await assert.rejects(()=>upgradePostgresDatabase(d.db),/reject10/)
  assert.equal((await d.db.queryOne("SELECT to_regclass('bill_originals') AS name"))?.name,null,'failed10 must roll back schema')
  await d.db.exec('ALTER TABLE schema_migrations DROP CONSTRAINT reject10')
  await upgradePostgresDatabase(d.db);await upgradePostgresDatabase(d.db)
  assert.deepEqual((await d.db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r=>r.version),[2,3,4,5,6,7,8,9,10,11,12])
  await d.db.exec("INSERT INTO vehicles(registration_number,vehicle_type,owner) VALUES('MIG18','Van','Owner'); INSERT INTO maintenance_bills(vehicle_id,request_id,request_payload,maintenance_date,description,currency,invoice_total,entry_actor) SELECT id,'migration18','{}','2025-01-01','Original','SEK',1,'trusted' FROM vehicles; INSERT INTO bill_originals(bill_id,reference,extension,sha256,byte_length,entry_actor) SELECT id,'bill-original-aaaaaaaa.pdf','.pdf',repeat('a',64),1,'trusted' FROM maintenance_bills; INSERT INTO bill_original_cleanup(reference,bill_id) SELECT 'bill-original-bbbbbbbb.pdf',id FROM maintenance_bills")
  for(const table of ['bill_originals' ,'bill_original_cleanup']) {
   assert.equal((await d.db.queryOne('SELECT relrowsecurity AS rls FROM pg_class WHERE oid=?::regclass',[table]))?.rls,true,'original tables require deliberate RLS')
   for(const role of ['anon','authenticated']) assert.equal((await d.db.queryOne("SELECT has_table_privilege(?,?,'SELECT,INSERT,UPDATE,DELETE') AS allowed",[role,`${d.schema}.${table}`]))?.allowed,false,'original table client ACL must be revoked')
   await d.db.exec(`GRANT USAGE ON SCHEMA ${d.schema} TO anon; GRANT SELECT ON ${table} TO anon; CREATE POLICY accidental_read ON ${table} FOR SELECT TO anon USING(true)`)
   await d.db.transaction(async tx=>{await tx.exec('SET LOCAL ROLE anon');assert.deepEqual((await tx.query(`SELECT * FROM ${table}`)).rows,[],'restrictive original RLS must deny accidental permissive policy')})
  }
  for(const role of ['anon','authenticated']) assert.equal((await d.db.queryOne("SELECT has_sequence_privilege(?,?,'USAGE,SELECT,UPDATE') AS allowed",[role,`${d.schema}.bill_original_cleanup_id_seq`]))?.allowed,false,'original cleanup sequence ACL must be revoked')
 } finally {await d.cleanup()}
})

test('original HTTP slow provider does not hold bill locks while invoice correction completes', { timeout: 90000 }, async () => {
 let release!:()=>void,reached!:()=>void
 const gate=new Promise<void>(r=>{release=r}),entered=new Promise<void>(r=>{reached=r})
 let held=false
 const storageFetch:typeof fetch=async(input,init)=>{
  const url=String(input instanceof Request?input.url:input)
  if(!held&&init?.method==='POST'&&url.includes('/object/photos/bill-original-')){held=true;reached();await gate}
  return fetch(input,init)
 }
 const r=await maintenanceFixture({storageFetch})
 let uploading:Promise<Response>|undefined,editing:Promise<Response>|undefined
 try{
  const {v,h,path}=await bill(r)
  uploading=r.request(path,'POST',upload())
  await entered
  // A real read is the positive control: the same persistence is responsive while transport is held.
  assert.equal((await r.read<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`)).lifetimeTotal,'1250.00')
  editing=r.request(`/v1/vehicles/${v.id}/maintenance/${h.bills[0].id}/edits`,'POST',{...billInput({description:'Corrected during upload',invoiceTotal:'750'}),expectedRevision:0,reason:'Invoice checked'})
  let timer:ReturnType<typeof setTimeout>|undefined
  const edited=await Promise.race([editing,new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),5000)})]);clearTimeout(timer)
  assert.ok(edited,'bill correction must finish while original provider transport remains held')
  assert.equal(edited.status,201)
  const parallel=await r.request(path,'POST',upload());assert.equal(parallel.status,201,'concurrent original retry must complete without retaining the blocked upload lock')
  release();const first=await uploading;assert.equal(first.status,201);assert.deepEqual(await first.json(),await parallel.json(),'concurrent original uploads must return the same immutable record')
  const saved=await r.read<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`)
  assert.equal(saved.bills[0].description,'Corrected during upload');assert.equal(saved.bills[0].original.invoiceTotal,'1250.00');assert.equal(saved.lifetimeTotal,'750.00')
  assert.equal((await r.read<BillOriginalContent>(path)).dataBase64,pdf.toString('base64'))
 }finally{release();try{await uploading;await editing}finally{await r.cleanup()}}
})

test('original HTTP cleanup preserves an aged upload whose real provider response is still in flight', { timeout: 90000 }, async () => {
 let release!:()=>void,reached!:()=>void,held=false,reference=''
 const gate=new Promise<void>(r=>{release=r}),entered=new Promise<void>(r=>{reached=r})
 const storageFetch:typeof fetch=async(input,init)=>{
  const url=String(input instanceof Request?input.url:input)
  const hold=!held&&init?.method==='POST'&&url.includes('/object/photos/bill-original-')
  if(hold){held=true;reference=new URL(url).pathname.split('/').at(-1)!}
  const response=await fetch(input,init)
  // Preserve the actual provider result and bytes; delay only its delivery to the application.
  if(hold){reached();await gate}
  return response
 }
 const r=await maintenanceFixture({storageFetch})
 let first:Promise<Response>|undefined
 try{
  const {v,path}=await bill(r)
  const secondBill=await r.create<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`,billInput({description:'Second original'}))
  const secondPath=`/v1/vehicles/${v.id}/maintenance/${secondBill.bills.at(-1)!.id}/original`
  first=r.request(path,'POST',upload());await entered
  // An old creation time alone must never authorize sweeping an active provider operation.
  await r.database.db.query("UPDATE bill_original_cleanup SET created_at=CURRENT_TIMESTAMP-INTERVAL '2 hours' WHERE reference=?",[reference])
  assert.equal((await r.request(secondPath,'POST',upload(png,'.png'))).status,201)
  release();assert.equal((await first).status,201,'in-flight original must survive another request old-intent cleanup')
  assert.equal((await r.read<BillOriginalContent>(path)).dataBase64,pdf.toString('base64'),'aged active upload must retain its exact original PDF bytes')
  assert.equal((await r.read<BillOriginalContent>(secondPath)).dataBase64,png.toString('base64'))
 }finally{release();try{await first}finally{await r.cleanup()}}
})
