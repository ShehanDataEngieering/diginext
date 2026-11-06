import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

async function held(options: Parameters<typeof valuableFixture>[0] = {}) {
  const r = await valuableFixture({ ...options, prepareDatabase: addKitReviews })
  try {
    const root=`/v1/valuable-units/${r.unit.id}`
    await r.save(root+'/checklist','POST',{expectedVersion:0,components:['Motor']})
    const check={checklistVersion:1,photoRefs:[],overviewConfirmed:false,answers:[],exceptionReason:'Transit exception approved'}
    await r.save(root+'/move','POST',{movement:r.movement(),toProjectId:r.p.id,check})
    const state=await r.save<ValuableUnit>(root+'/move','POST',{movement:r.movement({expectedRevision:1,fromProjectId:r.p.id,eventDate:'2026-11-02'}),toProjectId:null,check:{...check,exceptionReason:null}})
    return {...r,root,check,state,input:{requestId:randomUUID(),holdId:state.holds[0].id,expectedRevision:2,decision:'as-is',reason:'Reviewed limited use',condition:'Motor still usable'}}
  } catch(e) {await r.cleanup();throw e}
}

test('release of one specific hold never clears a later hold even on an identical old retry', {timeout:120000},async()=>{
  const r=await held()
  try {
    await r.save(r.root+'/release','POST',r.input)
    await r.save(r.root+'/move','POST',{movement:r.movement({expectedRevision:2,eventDate:'2026-11-03'}),toProjectId:r.q.id,check:r.check})
    const latest=await r.save<ValuableUnit>(r.root+'/move','POST',{movement:r.movement({expectedRevision:3,fromProjectId:r.q.id,eventDate:'2026-11-04'}),toProjectId:null,check:{...r.check,exceptionReason:null}})
    assert.equal(latest.holds.length,1,'later physical return creates its own new current hold')
    assert.notEqual(latest.holds[0].id,r.input.holdId)
    const replay=await r.save<ValuableUnit>(r.root+'/release','POST',r.input)
    assert.deepEqual(replay.holds,latest.holds,'retry of an old release must never clear a newer hold')
    assert.equal((await r.request(r.root+'/release','POST',{...r.input,requestId:randomUUID(),expectedRevision:4})).status,409,'a new request cannot release an old inactive hold')
    assert.equal((await r.request('/v1/item-units/move','POST',r.move(r.p.id,r.movement({expectedRevision:4,eventDate:'2026-11-05'})))).status,409,'new hold still blocks alternate reassignment')
  }finally{await r.cleanup()}
})

test('real provider verification runs outside locks and a concurrent revocation denies release at commit', {timeout:120000},async()=>{
  let hold=false,subject=''
  let arrived!:()=>void,release!:()=>void
  const received=new Promise<void>(r=>{arrived=r}), continueResponse=new Promise<void>(r=>{release=r})
  const r=await held({accountsFetch:async(input,init)=>{
    const response=await fetch(input,init)
    if(hold && (!init?.method || init.method==='GET') && new URL(String(input)).pathname.endsWith('/admin/users/'+subject)){
      assert.equal(response.status,200,'delayed verification must receive the real owned provider account');arrived();await continueResponse
    }
    return response
  }})
  let pending:Promise<Response>|undefined
  try{
    subject=r.reviewer.id
    await r.save('/v1/kit-reviewers','POST',{requestId:randomUUID(),subject,designated:true,reason:'Review duty'})
    hold=true;pending=r.request(r.root+'/release','POST',r.input,2)
    await Promise.race([received,new Promise<never>((_,reject)=>{const t=setTimeout(()=>reject(new Error('provider verification seam not reached')),10000);t.unref()})])
    await r.database.db.transaction(async tx=>{await tx.exec("SET LOCAL lock_timeout='1500ms'");await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_schema()), hashtext(?))',[':unit-assignment-writes'])})
    await r.save('/v1/kit-reviewers','POST',{requestId:randomUUID(),subject,designated:false,reason:'Duty revoked during verification'})
    release()
    assert.equal((await pending).status,403,'revocation during real verification must deny the eventual locked release')
    assert.equal((await r.save<ValuableUnit[]>('/v1/valuable-units','GET'))[0].holds.length,1,'revoked in-flight release leaves its hold intact')
  }finally{release();await pending?.catch(()=>undefined);await r.cleanup()}
})
