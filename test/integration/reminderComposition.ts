import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { accountGateway } from '../support/accountGateway'
import { signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { reminderFixture, insuranceInput } from '../support/reminders'
import type { ReminderAuthorityState, KitCapabilities } from '../../src/shared/ipc'

test('both guards release no-effect admission denial and preserve healthy authorized retry',{timeout:180000},async()=>{
 let effects=0,target=''
 const r=await reminderFixture({both:true,accountsFetch:async(input,init)=>{
   if(String(input).includes('/auth/v1/admin/users/')&&['PUT','DELETE'].includes(init?.method??''))effects++
   return fetch(input,init)
 }})
 try{
  target=r.staff.id
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:target,active:true})
  assert.equal((await r.read<KitCapabilities>('/v1/kit-reviewers','staff')).canReview,false,'reminder appointment grants no kit powers')
  await r.create('/v1/kit-reviewers',{requestId:randomUUID(),subject:r.ordinary.id,designated:true,reason:'Independent kit staff'})
  const body={password:'Composition-owned-password-30!'}
  for(const [id,actor] of [[target,'ordinary'],[r.ordinary.id,'staff']] as const)for(const [method,suffix,input] of [['PATCH','/password',body],['PATCH','/disabled',{disabled:true}],['DELETE','',undefined]] as const){
   const denied=await r.request(`/v1/users/${id}${suffix}`,method,input,actor)
   // A pending response after a no-effect denial must not hide the recovery
   // assertion behind the ordinary403 assertion below.
   if(denied.status===409)assert.equal((await r.request(`/v1/users/${id}/password`,'PATCH',body)).status,200,'healthy authorized retry follows a no-effect inner denial')
   assert.equal(denied.status,403,'either protected set denies ordinary takeover')
  }
  assert.equal(effects,0,'admission denial never starts the real provider mutation')
  assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',body)).status,200,'healthy authorized retry follows a no-effect inner denial')
  assert.equal(effects,1,'both guards surround exactly one actual provider effect')
  assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',{password:'bad'})).status,400,'local validation denial releases both reservations')
  assert.equal(effects,1,'local validation does not start another provider mutation')
  assert.equal((await signInTestAccount(r.staff.email,body.password)).userId,target,'local validation retains the confirmed real password')
  await r.create('/v1/kit-reviewers',{requestId:randomUUID(),subject:target,designated:true,reason:'Both independent capabilities'})
  r.sessions[1]=await signInTestAccount(r.staff.email,body.password)
  assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',body,'staff')).status,200,'verified dual-capability target owner can reset itself')
  r.sessions[1]=await signInTestAccount(r.staff.email,body.password)
  assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:true},'staff')).status,200,'verified dual-capability target owner can disable itself')
  assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:false})).status,200)
  r.sessions[1]=await signInTestAccount(r.staff.email,body.password)
  assert.equal((await r.request(`/v1/users/${target}`,'DELETE',undefined,'staff')).status,200,'verified dual-capability target owner can delete itself')
  assert.equal(effects,5,'each permitted composed lifecycle action has one provider effect')
  assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','ordinary')).canMaintain,false,'kit appointment grants no reminder powers')
 }finally{await r.cleanup()}
})


test('both guards hold the same actual unknown late Auth effect without replay or capability grants',{timeout:180000},async()=>{
 const gateway=await accountGateway();let r:Awaited<ReturnType<typeof reminderFixture>>|undefined
 try{
  r=await reminderFixture({both:true,accountsFetch:gateway.fetch})
  gateway.holdNextReset(r.staff.id)
  const password='Late-owned-effect-30!'
  assert.equal((await r.request(`/v1/users/${r.staff.id}/password`,'PATCH',{password},'ordinary')).status,503,'unknown actual submission cannot claim success')
  assert.equal(gateway.captured(),true,'same actual Auth mutation is captured before late forwarding')
  for(const [path,input] of [['/v1/kit-reviewers',{requestId:randomUUID(),subject:r.staff.id,designated:true,reason:'Must wait'}],['/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:r.staff.id,active:true}]] as const)assert.equal((await r.request(path,'POST',input)).status,409,'both designation sets reject the actual unknown target')
  assert.equal(await gateway.flush(),200,'same late Auth request really completes')
  const session=await signInTestAccount(r.staff.email,password)
  assert.equal(session.userId,r.staff.id,'new credentials prove the actual late effect')
  assert.equal((await r.request(`/v1/users/${r.staff.id}/password`,'PATCH',{password},'ordinary')).status,409,'unknown composed action never automatically replays')
  assert.equal(gateway.writes(),1);assert.equal(gateway.forwardedWrites(),1,'both guards invoke only one real late provider request')
  assert.equal((await r.database.db.queryOne('SELECT in_flight AS held FROM kit_account_actions WHERE subject = ?',[r.staff.id]))?.held,true,'unknown effect retains the durable kit reservation')
  assert.equal((await r.database.db.queryOne('SELECT reservation IS NOT NULL AS held FROM reminder_account_lifecycle WHERE issuer = ? AND subject = ?',[r.issuer,r.staff.id]))?.held,true,'unknown effect retains the durable reminder reservation')
  const rem=await fetch(r.service.url+'/v1/reminder-authority',{headers:{Authorization:`Bearer ${session.token}`}})
  assert.equal((await rem.json() as ReminderAuthorityState).canMaintain,false,'late password control cannot acquire reminder powers')
  const kit=await fetch(r.service.url+'/v1/kit-reviewers',{headers:{Authorization:`Bearer ${session.token}`}})
  assert.equal(kit.status,409,'actual unknown kit reservation stays held after late completion')
 }finally{try{await gateway.flush()}finally{try{await r?.cleanup()}finally{await gateway.cleanup()}}}
})

test('both persisted protection sets survive config loss without granting role powers',{timeout:180000},async()=>{
 const r=await reminderFixture({both:true});let missing:Awaited<ReturnType<typeof startTestService>>|undefined
 try{
  await r.create('/v1/kit-reviewers',{requestId:randomUUID(),subject:r.staff.id,designated:true,reason:'Protected both'})
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:r.staff.id,active:true})
  missing=await startTestService(r.database.db)
  const call=(id:string,method:string,suffix:string,body:unknown,who=2)=>fetch(`${missing!.url}/v1/users/${id}${suffix}`,{method,headers:{Authorization:`Bearer ${r.sessions[who].token}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
  for(const id of [r.owner.id,r.staff.id])for(const [method,suffix,body]of [['PATCH','/password',{password:'Denied-owned-30!'}],['PATCH','/disabled',{disabled:true}],['DELETE','',undefined]]as const)assert.equal((await call(id,method,suffix,body)).status,403,'configuration loss does not drop either persisted protection set')
  assert.equal((await call(r.staff.id,'PATCH','/password',{password:'Self-owned-30!'},1)).status,200,'verified protected account owner remains permitted without configuration')
  r.sessions[1]=await signInTestAccount(r.staff.email,'Self-owned-30!')
  for(const path of ['/v1/kit-reviewers','/v1/reminder-authority']){
   const response=await fetch(missing.url+path,{headers:{Authorization:`Bearer ${r.sessions[1].token}`}});assert.equal(response.status,200)
   const s=await response.json() as KitCapabilities&ReminderAuthorityState
   assert.equal(s.canAppoint,false);assert.equal(path.includes('kit')?s.canReview:s.canMaintain,false,'protection never substitutes for missing runtime authority')
  }
 }finally{await missing?.cleanup();await r.cleanup()}
})

test('reminder appointment rejects a completed account action after its real target lookup began',{timeout:180000},async()=>{
 let release!:()=>void,reached!:()=>void;const gate=new Promise<void>(r=>{release=r}),atGate=new Promise<void>(r=>{reached=r});let target='',hold=true
 const r=await reminderFixture({both:true,accountsFetch:async(input,init)=>{
  const response=await fetch(input,init)
  if(hold&&target&&String(input).endsWith('/'+target)&&init?.method==='GET'){hold=false;reached();await gate}
  return response
 }})
 try{
  target=r.staff.id
  const appointment=r.request('/v1/reminder-authority','POST',{requestId:randomUUID(),expectedRevision:0,subject:target,active:true})
  await Promise.race([atGate,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Actual target lookup did not reach gate')),15000).unref())])
  const password='Completed-race-owned-30!'
  assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',{password},'ordinary')).status,200)
  assert.equal((await signInTestAccount(r.staff.email,password)).userId,target,'completed race includes a real password effect')
  release();const response=await appointment
  assert.equal(response.status,409,'completed account change invalidates the earlier reminder target lookup')
  assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority')).maintainers.includes(target),false,'stale target lookup grants no reminder authority')
 }finally{release();await r.cleanup()}
})

test('protected disable and delete reserve both capabilities through one real provider effect',{timeout:240000},async()=>{
 let target='',method='',release=()=>{},reached=()=>{},gate=Promise.resolve(),atGate=Promise.resolve(),effects=0
 const r=await reminderFixture({both:true,accountsFetch:async(input,init)=>{
  if(target&&String(input).endsWith('/'+target)&&init?.method===method){effects++;reached();await gate}
  return fetch(input,init)
 }})
 try{
  target=r.staff.id
  await r.create('/v1/kit-reviewers',{requestId:randomUUID(),subject:target,designated:true,reason:'Both protected'})
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:target,active:true})
  for(const operation of ['disable','delete']){
   method=operation==='disable'?'PUT':'DELETE';gate=new Promise<void>(r=>{release=r});atGate=new Promise<void>(r=>{reached=r})
   const pending=r.request(`/v1/users/${target}${operation==='disable'?'/disabled':''}`,operation==='disable'?'PATCH':'DELETE',operation==='disable'?{disabled:true}:undefined)
   await Promise.race([atGate,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Actual provider operation did not reach gate')),15000).unref())])
   assert.equal((await r.request('/v1/kit-reviewers','POST',{requestId:randomUUID(),subject:target,designated:false,reason:'Concurrent revocation'})).status,409,'kit revocation respects pending protected lifecycle')
   assert.equal((await r.request('/v1/reminder-authority','POST',{requestId:randomUUID(),expectedRevision:1,subject:target,active:false})).status,409,'reminder revocation respects pending protected lifecycle')
   assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','staff')).canMaintain,false,'pending account cannot exercise reminder powers')
   release();assert.equal((await pending).status,200)
   method=''
   if(operation==='disable'){
    assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:false})).status,200)
    r.sessions[1]=await signInTestAccount(r.staff.email,r.staff.password)
   }
  }
  assert.equal(effects,2,'held disable and delete each have one actual provider effect')
 }finally{release();await r.cleanup()}
})

test('completed Auth action invalidates an earlier active reminder actor verification',{timeout:180000},async()=>{
 let target='',armed=false,release!:()=>void,reached!:()=>void
 const gate=new Promise<void>(r=>{release=r}),atGate=new Promise<void>(r=>{reached=r})
 const r=await reminderFixture({both:true,accountsFetch:async(input,init)=>{
  const response=await fetch(input,init)
  if(armed&&String(input).endsWith('/'+target)&&init?.method==='GET'){armed=false;reached();await gate}
  return response
 }})
 try{
  target=r.staff.id
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:target,active:true})
  const v=await r.create<{id:number}>('/v1/vehicles',{registrationNumber:'ACTOR30',vehicleType:'Van',owner:'Diginext'})
  armed=true
  const pending=r.request(`/v1/vehicles/${v.id}/deadlines`,'POST',{requestId:randomUUID(),expectedRevision:0,action:'record',completionDate:null,reason:'',facts:{kind:'inspection',deadline:'2029-05-19'}},'staff')
  await Promise.race([atGate,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Actual actor lookup did not reach gate')),15000).unref())])
  const password='Actor-current-owned-30!'
  assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',{password})).status,200)
  assert.equal((await signInTestAccount(r.staff.email,password)).userId,target)
  release()
  assert.equal((await pending).status,403,'completed Auth action rejects stale reminder actor verification')
  assert.equal((await r.read<{inspection:{records:unknown[]}}>(`/v1/vehicles/${v.id}/deadlines`)).inspection.records.length,0,'stale actor commits no deadline record')
 }finally{release();await r.cleanup()}
})


test('mismatched reminder owner issuer preserves permitted account actions and persisted protections',{timeout:240000},async()=>{
 let effects=0
 const accountsFetch:typeof fetch=async(input,init)=>{if(['PUT','DELETE'].includes(init?.method??''))effects++;return fetch(input,init)}
 const r=await reminderFixture({both:true,accountsFetch})
 let mismatch:Awaited<ReturnType<typeof startTestService>>|undefined
 try{
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:r.staff.id,active:true})
  const v=await r.create<{id:number}>('/v1/vehicles',{registrationNumber:'MISMATCH30',vehicleType:'Van',owner:'Diginext'})
  mismatch=await startTestService(r.database.db,{kitAuthority:{issuer:r.issuer,subject:r.owner.id},reminders:{owner:{issuer:r.issuer+'/mismatched',subject:r.owner.id}},accountsFetch})
  const request=(path:string,method='GET',body?:unknown,who=0)=>fetch(mismatch!.url+path,{method,headers:{Authorization:`Bearer ${r.sessions[who].token}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
  const state=await (await request('/v1/reminder-authority')).json() as ReminderAuthorityState
  assert.equal(state.canAppoint,false);assert.equal(state.canMaintain,false,'mismatched reminder issuer grants no role powers')
  assert.equal((await request(`/v1/vehicles/${v.id}/deadlines`,'POST',insuranceInput())).status,403,'mismatched reminder issuer keeps record authority closed')
  const otherPassword='Mismatch-other-owned-30!'
  assert.equal((await request(`/v1/users/${r.ordinary.id}/password`,'PATCH',{password:otherPassword},1)).status,200,'mismatched reminder owner issuer preserves ordinary other-account management')
  r.sessions[2]=await signInTestAccount(r.ordinary.email,otherPassword)
  for(const id of [r.owner.id,r.staff.id])for(const [method,suffix,body]of [['PATCH','/password',{password:'Denied-mismatch-owned-30!'}],['PATCH','/disabled',{disabled:true}],['DELETE','',undefined]]as const)assert.equal((await request(`/v1/users/${id}${suffix}`,method,body,2)).status,403,'mismatched reminder config retains persisted protected-account restrictions')
  assert.equal(effects,1,'denied mismatched-config admission starts no provider mutation')
  assert.equal((await request(`/v1/users/${r.ordinary.id}/disabled`,'PATCH',{disabled:true},1)).status,200)
  assert.equal((await request(`/v1/users/${r.ordinary.id}/disabled`,'PATCH',{disabled:false},1)).status,200)
  r.sessions[2]=await signInTestAccount(r.ordinary.email,otherPassword)
  const selfPassword='Mismatch-self-owned-30!'
  assert.equal((await request(`/v1/users/${r.staff.id}/password`,'PATCH',{password:selfPassword},1)).status,200,'verified protected target owner can reset itself under mismatched reminder config')
  r.sessions[1]=await signInTestAccount(r.staff.email,selfPassword)
  assert.equal((await request(`/v1/users/${r.staff.id}/disabled`,'PATCH',{disabled:true},1)).status,200,'verified protected target owner can disable itself under mismatched reminder config')
  assert.equal((await r.request(`/v1/users/${r.staff.id}/disabled`,'PATCH',{disabled:false})).status,200,'restored trusted service binding can enable the owned protected target')
  r.sessions[1]=await signInTestAccount(r.staff.email,selfPassword)
  assert.equal((await request(`/v1/users/${r.staff.id}`,'DELETE',undefined,1)).status,200,'verified protected target owner can delete itself under mismatched reminder config')
  assert.equal((await request(`/v1/users/${r.ordinary.id}`,'DELETE')).status,200,'unprotected other-account delete remains available under mismatched reminder config')
  assert.equal(effects,8,'each permitted mismatched-config lifecycle action invokes the provider exactly once')
  assert.equal((await (await request('/v1/reminder-authority')).json() as ReminderAuthorityState).canAppoint,false,'permitted lifecycle actions never grant reminder designation authority')
 }finally{try{await mismatch?.cleanup()}finally{await r.cleanup()}}
})
