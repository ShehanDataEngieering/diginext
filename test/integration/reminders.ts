import { recordFixture } from '../support/fixtures'
import { cleanupAuthIntent } from '../support/ownedIdentity'
import { loadTestEnvironment } from '../support/environment'
import { signInTestAccount } from '../support/authAccount'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import type { DeadlineHistory, ReminderAuthorityState, Vehicle } from '../../src/shared/ipc'
import { reminderFixture, insuranceInput } from '../support/reminders'

test('reminder authority permits only the verified owner to appoint separate maintainers', { timeout: 180000 }, async () => {
  const r = await reminderFixture()
  try {
    assert.equal((await r.request('/v1/reminder-authority')).status, 200, 'missing capability: separate reminder designation authority')
    const v = await r.create<Vehicle>('/v1/vehicles', { registrationNumber: 'AUTH30', vehicleType: 'Van', owner: 'Diginext' }), path = `/v1/vehicles/${v.id}/deadlines`
    assert.equal((await r.request(path, 'POST', insuranceInput(), 'staff')).status, 403, 'ordinary staff cannot maintain records')
    const appointment = { requestId: randomUUID(), expectedRevision: 0, subject: r.staff.id, active: true, actor: r.owner.id, isAdmin: true }
    assert.equal((await r.request('/v1/reminder-authority','POST',appointment,'staff')).status, 403, 'ordinary account management cannot appoint maintainers')
    await r.database.db.exec("CREATE FUNCTION fail_authority_late() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Controlled authority commit failure'; END $$; CREATE CONSTRAINT TRIGGER fail_authority_late AFTER INSERT ON reminder_authority_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_authority_late();")
    assert.equal((await r.request('/v1/reminder-authority','POST',appointment)).status,503,'late designation fault cannot report success')
    assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','staff')).canMaintain,false,'late designation fault rolls back membership and audit together')
    assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority')).revision,0,'failed designation leaves no completed audit revision')
    await r.database.db.exec('DROP TRIGGER fail_authority_late ON reminder_authority_events; DROP FUNCTION fail_authority_late();')
    await r.create('/v1/reminder-authority', appointment)
    assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','staff')).canMaintain,true, 'appointment grants the separate reminder capability')
    const saved = await r.create<DeadlineHistory>(path, insuranceInput(), 'staff')
    assert.equal(saved.insurance.records[0].entryActor,r.staff.email, 'audit actor is verified rather than supplied')
    assert.equal(saved.insurance.records[0].actorSubject,r.staff.id)
    assert.equal(saved.insurance.records[0].actorIssuer,r.issuer)
    for (const target of [r.owner.id,r.staff.id]) {
      for (const [method,suffix,body] of [['PATCH','/password',{password:'Disposable-test-only-30!'}],['PATCH','/disabled',{disabled:true}],['DELETE','',undefined]] as const) {
        assert.equal((await r.request(`/v1/users/${target}${suffix}`,method,body,'ordinary')).status,403,'ordinary staff cannot reset disable or delete protected reminder accounts')
      }
    }
    assert.equal((await r.request(`/v1/users/${r.ordinary.id}/password`,'PATCH',{password:'Disposable-test-only-30!'},'staff')).status,200,'ordinary account management remains unchanged')
    const revoke = { requestId:randomUUID(), expectedRevision:1,subject:r.staff.id,active:false }
    assert.equal((await r.request('/v1/reminder-authority','POST',revoke,'staff')).status,403,'maintainers cannot appoint or revoke themselves')
    await r.create('/v1/reminder-authority',revoke)
    assert.equal((await r.read<ReminderAuthorityState>('/v1/reminder-authority','staff')).canMaintain,false,'revocation removes reminder authority immediately')
    assert.equal((await r.request(path,'POST',insuranceInput({action:'correct',expectedRevision:1,reason:'Denied'}),'staff')).status,403,'revoked staff cannot change records')
    assert.deepEqual((await r.read<DeadlineHistory>(path)).insurance.records,saved.insurance.records,'denied changes preserve all policy history')

  } finally { await r.cleanup() }
})

test('reminder lifecycle reservations serialize designation with real provider changes without holding DB locks', { timeout:180000 }, async () => {
  let release!:()=>void, reached!:()=>void
  const gate=new Promise<void>(r=>{release=r}),atGate=new Promise<void>(r=>{reached=r})
  let target='', held=false, mutations=0
  let recreatedCleanup: (()=>Promise<void>) | undefined
  const r=await reminderFixture({accountsFetch:async(input,init)=>{
    if(target && String(input).endsWith(`/auth/v1/admin/users/${target}`) && init?.method==='PUT'){
      mutations++
      if(!held){held=true;reached();await gate}
    }
    return fetch(input,init)
  }})
  try {
    target=r.staff.id
    const pending=r.request(`/v1/users/${target}/password`,'PATCH',{password:'Disposable-race-test-only-30!'},'ordinary')
    await Promise.race([atGate,new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('provider gate not reached')),15000).unref())])
    const appoint={requestId:randomUUID(),expectedRevision:0,subject:target,active:true}
    assert.equal((await r.request('/v1/reminder-authority','POST',appoint)).status,409,'pending password reset cannot race designation')
    const v=await r.create<Vehicle>('/v1/vehicles',{registrationNumber:'UNLOCKED30',vehicleType:'Van',owner:'Diginext'})
    assert.ok(v.id,'provider I/O must not hold the DB or movement lock')
    assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:true})).status,409,'concurrent target lifecycle actions serialize')
    release();assert.equal((await pending).status,200,'one pending provider action finishes normally')
    assert.equal(mutations,1,'actual provider mutation executes exactly once')
    await r.create('/v1/reminder-authority',appoint)
    r.sessions[1] = await signInTestAccount(r.staff.email,'Disposable-race-test-only-30!')
    assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',{password:'Denied-test-only-30!'},'ordinary')).status,403,'designation protects against a later ordinary reset')
    assert.equal(mutations,1,'denied lifecycle action cannot reach provider')
    assert.equal((await r.request(`/v1/users/${target}/password`,'PATCH',{password:'Owner-reset-test-only-30!'},'staff')).status,200,'verified target owner may reset their protected account')
    assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:true})).status,200,'verified Avishka may disable a protected maintainer')
    assert.equal((await r.request(`/v1/users/${target}/disabled`,'PATCH',{disabled:false})).status,200,'verified Avishka can restore a protected maintainer')
    assert.equal((await r.request(`/v1/users/${target}`,'DELETE')).status,200,'verified Avishka may delete a protected maintainer')
    const values=loadTestEnvironment(),intent=recordFixture({kind:'auth-intent',id:r.staff.email,email:r.staff.email,projectRef:values.DIGINEXT_TEST_PROJECT_REF})
    recreatedCleanup=async()=>{await cleanupAuthIntent(r.staff.email);intent.forget()}
    const recreated=await r.create<{id:string}>('/v1/users',{email:r.staff.email,password:'Recreated-owned-test-only-30!'})
    assert.notEqual(recreated.id,target,'recreated email receives a different immutable subject')
    const session=await signInTestAccount(r.staff.email,'Recreated-owned-test-only-30!')
    const metadata=await fetch(`${values.SUPABASE_URL}/auth/v1/user`,{method:'PUT',headers:{Authorization:`Bearer ${session.token}`,apikey:values.VITE_SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({data:{name:'Avishka',isAdmin:true,reminderMaintainer:true}})})
    assert.equal(metadata.status,200,'forged user metadata is stored only on the owned disposable account')
    const authority=await fetch(r.service.url+'/v1/reminder-authority',{headers:{Authorization:`Bearer ${session.token}`}})
    assert.equal(authority.status,200)
    const state=await authority.json() as ReminderAuthorityState
    assert.equal(state.canMaintain,false,'email recreation names and user metadata never grant reminder authority')
    assert.equal(state.canAppoint,false)

  } finally {release();try{await recreatedCleanup?.()}finally{await r.cleanup()}}
})
