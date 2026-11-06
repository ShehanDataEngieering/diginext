import assert from 'node:assert/strict'
import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import {reminderFixture} from '../support/reminders'
import {accountGateway} from '../support/accountGateway'
import {signInTestAccount} from '../support/authAccount'
import type {Item,ItemUnitWithDetails,Project,UnitHistory,ValuableUnit,ReminderAuthorityState} from '../../src/shared/ipc'

const png='iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='
test('composed phone assignments retain checked kit safety and both common account guards',{timeout:240000},async()=>{
 const gateway=await accountGateway();let r:Awaited<ReturnType<typeof reminderFixture>>|undefined
 try{
  r=await reminderFixture({both:true,accountsFetch:gateway.fetch})
  const project=async(name:string)=>r!.create<Project>('/v1/projects',{name,location:null,updatedBy:null,lastUpdatedDate:null})
  const a=await project('Phone30 A'),b=await project('Phone30 B')
  const item=await r.create<Item>('/v1/items',{category:'Composed equipment',name:'Phone30 drill',initialStock:0})
  const unit=await r.create<ItemUnitWithDetails>('/v1/item-units',{itemId:item.id,serialId:'PHONE30',assignedProjectId:null,status:'Available',auditDate:null,remarks:null,photoEvidenceRef:null})
  const path=`/v1/item-units/${unit.id}`,valuable=`/v1/valuable-units/${unit.id}`
  const movement=(expectedRevision:number,fromProjectId:number|null,eventDate:string)=>({requestId:randomUUID(),expectedRevision,fromProjectId,eventDate,eventOrder:1,assignedBy:{kind:'name' as const,name:'Phone responsible person'},reason:''})
  const first=await r.request(path+'/assignment','POST',{serialId:'PHONE30',toProjectId:a.id,optionalPhotoRef:null,movement:movement(0,null,'2026-11-01')},'staff')
  assert.equal(first.status,200,'composed phone assignment reaches the same authenticated inventory service')
  await r.request(valuable,'PUT',{valuable:true,expectedRevision:1}).then(response=>assert.equal(response.status,200))
  const before=await r.read<UnitHistory>(path+'/history')
  const forged=await r.request(path+'/assignment','POST',{serialId:'PHONE30',toProjectId:b.id,optionalPhotoRef:null,movement:movement(1,a.id,'2026-11-02'),valuable:false,holds:[],check:{complete:true},principal:{subject:r.owner.id}},'staff')
  assert.equal(forged.status,409,'composed phone route requires an actual checked kit movement')
  assert.deepEqual(await r.read(path+'/history'),before)
  await r.create(valuable+'/checklist',{expectedVersion:0,components:['Motor']})
  const photo=await r.create<{reference:string}>('/v1/photos',{extension:'.png',dataBase64:png})
  const returned=await r.create<ValuableUnit>(valuable+'/move',{movement:movement(1,a.id,'2026-11-02'),toProjectId:null,check:{checklistVersion:1,photoRefs:[photo.reference],overviewConfirmed:true,answers:[{component:'Motor',status:'missing'}],exceptionReason:null}})
  assert.equal(returned.holds.length,1,'actual checked return establishes the composed phone hold')
  await r.create('/v1/kit-reviewers',{requestId:randomUUID(),subject:r.staff.id,designated:true,reason:'Independent kit reviewer'})
  await r.create('/v1/reminder-authority',{requestId:randomUUID(),expectedRevision:0,subject:r.staff.id,active:true})
  assert.equal((await r.request(`/v1/users/${r.staff.id}/password`,'PATCH',{password:'Denied-phone30-owned!'},'ordinary')).status,403,'phone-era staff sessions still reach both protected account boundaries')
  assert.equal(gateway.writes(),0,'protected admission denial starts no Auth provider mutation')
  gateway.holdNextReset(r.staff.id)
  const password='Late-phone30-owned-effect!'
  assert.equal((await r.request(`/v1/users/${r.staff.id}/password`,'PATCH',{password})).status,503)
  assert.equal(await gateway.flush(),200,'same actual late Auth effect completes once')
  r.sessions[1]=await signInTestAccount(r.staff.email,password)
  const heldHistory=await r.read<UnitHistory>(path+'/history')
  assert.equal((await r.request(path+'/assignment','POST',{serialId:'PHONE30',toProjectId:b.id,optionalPhotoRef:null,movement:movement(2,null,'2026-11-03'),valuable:false,holds:[],check:{complete:true}},'staff')).status,409,'late Auth control cannot bypass the checked phone hold')
  assert.deepEqual(await r.read(path+'/history'),heldHistory,'denied composed phone action preserves all movement facts')
  assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','staff')).canMaintain,false)
  assert.equal((await r.request('/v1/kit-reviewers','GET',undefined,'staff')).status,409)
  assert.equal((await r.database.db.queryOne('SELECT in_flight AS held FROM kit_account_actions WHERE subject=?',[r.staff.id]))?.held,true)
  assert.equal((await r.database.db.queryOne('SELECT reservation IS NOT NULL AS held FROM reminder_account_lifecycle WHERE issuer=? AND subject=?',[r.issuer,r.staff.id]))?.held,true)
  assert.equal((await r.request(`/v1/users/${r.staff.id}/password`,'PATCH',{password})).status,409,'composed shared account boundary never replays the unknown effect')
  assert.equal(gateway.writes(),1);assert.equal(gateway.forwardedWrites(),1,'all composed routes surround only one actual Auth effect')
 }finally{try{await gateway.flush()}finally{try{await r?.cleanup()}finally{await gateway.cleanup()}}}
})
