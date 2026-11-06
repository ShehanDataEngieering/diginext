import { signInTestAccount } from '../support/authAccount'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reminderFixture } from '../support/reminders'
import { startTestService } from '../support/service'

test('reminder protected accounts stay protected after trusted configuration becomes unavailable', { timeout:180000 }, async () => {
  const r=await reminderFixture()
  let restarted: Awaited<ReturnType<typeof startTestService>>|undefined
  try {
    await r.read('/v1/reminder-authority')
    restarted=await startTestService(r.database.db)
    const response=await fetch(`${restarted.url}/v1/users/${r.owner.id}/password`,{method:'PATCH',headers:{Authorization:`Bearer ${r.sessions[2].token}`,'Content-Type':'application/json'},body:JSON.stringify({password:'Disposable-new-test-only-30!'})})
    assert.equal(response.status,403,'configuration loss cannot reopen takeover of an already protected account')
  } finally { await restarted?.cleanup(); await r.cleanup() }
})

test('confirmed provider rejection permits ordinary account retry while uncertain real success holds the target',{timeout:180000},async()=>{
  let reject=true,lose=false,puts=0
  const r=await reminderFixture({accountsFetch:async(input,init)=>{
    if(init?.method!=='PUT')return fetch(input,init)
    puts++
    const headers=new Headers(init.headers)
    if(reject){headers.set('apikey','controlled-invalid-admin-key');headers.set('Authorization','Bearer controlled-invalid-admin-key')}
    const response=await fetch(input,{...init,headers})
    if(lose&&response.ok)throw new Error('Controlled lost provider reply after actual acceptance')
    return response
  }})
  try{
    const path=`/v1/users/${r.staff.id}/password`,body={password:'Confirmed-provider-retry-30!'}
    assert.equal((await r.request(path,'PATCH',body,'ordinary')).status,503,'real provider rejects invalid admin credentials without false success')
    assert.equal(puts,1,'qualified gateway rejection is one real attempted PUT')
    assert.equal((await signInTestAccount(r.staff.email,r.staff.password)).userId,r.staff.id,'original credentials prove the qualified gateway rejection made no password change')
    reject=false
    assert.equal((await r.request(path,'PATCH',body,'ordinary')).status,200,'confirmed provider rejection must preserve ordinary account retry')
    lose=true
    assert.equal((await r.request(path,'PATCH',{password:'Uncertain-provider-effect-30!'},'ordinary')).status,503,'lost actual provider reply cannot claim success')
    assert.equal((await signInTestAccount(r.staff.email,'Uncertain-provider-effect-30!')).userId,r.staff.id,'uncertain fixture includes an actual accepted change on its owned Auth account')
    const before=puts
    assert.equal((await r.request(path,'PATCH',{password:'Uncertain-provider-effect-30!'},'ordinary')).status,409,'uncertain provider outcome holds the account action')
    assert.equal(puts,before,'uncertain account retry must not execute provider mutation twice')
  }finally{await r.cleanup()}
})
