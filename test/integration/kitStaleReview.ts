import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { ValuableUnit } from '../../src/shared/ipc'
import { valuableFixture } from '../support/valuable'
import { addKitReviews } from '../../src/main/db/migrations/kitReviews'

test('restored release includes immutable captured expected parts when the checklist changed before a stale physical return', {timeout:120000},async()=>{
  const r=await valuableFixture({prepareDatabase:addKitReviews})
  try{
    const root=`/v1/valuable-units/${r.unit.id}`
    await r.save(root+'/checklist','POST',{expectedVersion:0,components:['Motor','Battery']})
    const photo=await r.save<{reference:string}>('/v1/photos','POST',{extension:'.png',dataBase64:'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='})
    const check={checklistVersion:1,photoRefs:[photo.reference],overviewConfirmed:true,answers:[{component:'Motor',status:'present'},{component:'Battery',status:'present'}],exceptionReason:null}
    await r.save(root+'/move','POST',{movement:r.movement(),toProjectId:r.p.id,check})
    await r.save(root+'/checklist','POST',{expectedVersion:1,components:['Motor']})
    const held=await r.save<ValuableUnit>(root+'/move','POST',{movement:r.movement({expectedRevision:1,fromProjectId:r.p.id,eventDate:'2026-11-02'}),toProjectId:null,check:{...check,answers:[{component:'Motor',status:'present'}]}})
    assert.equal(held.holds.length,1,'stale physical return must create a real persistent hold')
    assert.equal(held.checks.at(-1)?.submittedCheck?.checklistVersion,1,'original captured version must be retained')
    const input={requestId:randomUUID(),holdId:held.holds[0].id,expectedRevision:2,decision:'restored',reason:'Inspected returned kit',condition:'Motor usable',restoration:{...check,checklistVersion:2,answers:[{component:'Motor',status:'present'}]}}
    assert.equal((await r.request(root+'/release','POST',input)).status,409,'restored review must include expected parts from the immutable captured checklist before the stale return')
    const accepted=await r.save<ValuableUnit>(root+'/release','POST',{...input,restoration:{...input.restoration,answers:[{component:'Motor',status:'present'},{component:'Battery',status:'present'}]}})
    assert.equal(accepted.holds.length,0,'inspecting every captured and current part permits explicit restored release')
    assert.deepEqual(accepted.checks,held.checks,'restoration leaves the original stale-return evidence unchanged')
  }finally{await r.cleanup()}
})
