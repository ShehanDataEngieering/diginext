import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { DeadlineHistory, DeadlineInput, MaintenanceHistory, Vehicle } from '../../src/shared/ipc'
import { reminderFixture, insuranceInput } from '../support/reminders'

const van = { registrationNumber:'RECORD30',vehicleType:'Van',owner:'Diginext' }

test('deadline retries stale concurrent saves ownership history and separate maintenance totals', { timeout:180000 }, async () => {
  const r = await reminderFixture()
  try {
    const v = await r.create<Vehicle>('/v1/vehicles',van), path = `/v1/vehicles/${v.id}/deadlines`
    await r.create(`/v1/vehicles/${v.id}/maintenance`,{requestId:randomUUID(),maintenanceDate:'2026-01-01',description:'Original bill',invoiceTotal:'750',currency:'SEK'})
    const maintenance = await r.read<MaintenanceHistory>(`/v1/vehicles/${v.id}/maintenance`)
    const input = insuranceInput()
    const responses = await Promise.all([r.request(path,'POST',input),r.request(path,'POST',input)])
    assert.deepEqual(responses.map(x=>x.status),[201,201],'identical concurrent requests save once and both succeed')
    const first: DeadlineHistory = await responses[0].json()
    assert.deepEqual(await responses[1].json(),first,'retry preserves original audit and values')
    assert.equal((await r.request(path,'POST',{...input,reason:'Changed reuse'})).status,409,'changed request identity is rejected')
    const completion: DeadlineInput = {...insuranceInput(),action:'complete',expectedRevision:1,completionDate:'2026-11-01',facts:{kind:'insurance',company:'Renewed insurer',policyNumber:'NEXT30',startDate:'2026-11-01',deadline:'2027-11-01',premium:'9999999999999999.99',currency:'SEK'}}
    for (const change of [{completionDate:null},{facts:input.facts},{completionDate:'2028-01-01'}]) assert.equal((await r.request(path,'POST',{...completion,...change})).status,400,'completion needs actual date and a new deadline together')
    const renewal = await r.create<DeadlineHistory>(path,completion)
    assert.equal(renewal.insurance.records.length,2,'renewal retains both full policy versions')
    assert.equal(renewal.insurance.records[1].completionDate,'2026-11-01')
    assert.equal(renewal.insurance.records[1].facts.kind === 'insurance' && renewal.insurance.records[1].facts.premium,'9999999999999999.99','premium precision is preserved without rounding')
    const correction = {...completion,requestId:randomUUID(),action:'correct',expectedRevision:2,reason:'Correct notice',facts:{...completion.facts,deadline:'2027-12-01'}}
    assert.equal((await r.request(path,'POST',{...correction,reason:''})).status,400,'correction requires a reason')
    assert.equal((await r.request(path,'POST',{...correction,completionDate:null})).status,400,'correction cannot silently erase completion')
    const outcomes = await Promise.all([r.request(path,'POST',correction),r.request(path,'POST',{...correction,requestId:randomUUID(),reason:'Other editor'})])
    assert.deepEqual(outcomes.map(x=>x.status).sort(),[201,409],'distinct stale concurrent requests cannot overwrite an accepted version')
    const final = await r.read<DeadlineHistory>(path)
    assert.equal(final.insurance.records.length,3,'history contains original renewal and correction')
    assert.deepEqual(final.insurance.records.slice(0,2),renewal.insurance.records,'full prior values and audit survive a correction')
    assert.equal(final.insurance.records[2].entryActor,r.owner.email,'correction actor is verified')
    assert.ok(Date.parse(final.insurance.records[2].entryTime)>Date.now()-90000,'Entry Time is trusted')
    const other = await r.create<Vehicle>('/v1/vehicles',{...van,registrationNumber:'OTHER30'})
    assert.equal((await r.read<DeadlineHistory>(`/v1/vehicles/${other.id}/deadlines`)).insurance.records.length,0,'another vehicle cannot expose this insurance history')
    assert.deepEqual(await r.read(`/v1/vehicles/${v.id}/maintenance`),maintenance,'insurance never changes maintenance bills or totals')
    assert.equal(maintenance.lifetimeTotal,'750.00','maintenance total excludes insurance premium')
    for (const auth of ['', 'Bearer invalid', `Bearer ${r.sessions[0].token.split('.').slice(0,2).join('.')}.forged`]) {
      for (const method of ['GET','POST']) {
        const response = await fetch(r.service.url+path,{method,headers:{Authorization:auth,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(input):undefined})
        assert.equal(response.status,401,'independent HTTP verification denies missing and forged sessions')
      }
    }
    assert.deepEqual(await r.read(path),final,'denied operations leave persisted history unchanged')
  } finally { await r.cleanup() }
})

test('deadline civil statuses follow Stockholm across DST and host timezones', { timeout:180000 }, async () => {
  let now = Date.parse('2026-03-28T23:30:00Z')
  const r = await reminderFixture({now:()=>now}), originalTZ = process.env.TZ
  try {
    const v = await r.create<Vehicle>('/v1/vehicles',van), path = `/v1/vehicles/${v.id}/deadlines`
    await r.create(path,insuranceInput({facts:{kind:'insurance',company:'Calendar insurer',policyNumber:'DATE30',startDate:'2026-03-30',deadline:'2026-04-02',premium:'0.10',currency:'SEK'}}))
    await r.create(path,{requestId:randomUUID(),expectedRevision:0,action:'record',completionDate:null,reason:'',facts:{kind:'inspection',deadline:'2026-03-30'}})
    for (const host of ['UTC','America/Los_Angeles','Asia/Tokyo']) for (const [clock,today,status,days,inspectionDays] of [
      ['2026-03-28T23:30:00Z','2026-03-29','not-started',4,1],
      ['2026-03-29T22:30:00Z','2026-03-30','active',3,0],
      ['2026-04-01T22:30:00Z','2026-04-02','active',0,-3],
      ['2026-04-02T22:30:00Z','2026-04-03','expired',-1,-4]
    ] as const) {
      process.env.TZ=host; now=Date.parse(clock)
      const h=await r.read<DeadlineHistory>(path)
      assert.equal(h.today,today,'civil today must use Stockholm independently of host timezone and DST')
      assert.equal(h.insurance.status,status,'insurance status respects coverage start and expiry day')
      assert.equal(h.insurance.daysRemaining,days,'insurance days use civil date difference without inclusive counting')
      assert.equal(h.inspection.daysRemaining,inspectionDays,'official inspection deadline drives days remaining')
      assert.equal(h.inspection.status,inspectionDays<0?'overdue':'due','inspection becomes overdue only after its official deadline')
    }
    for (const [clock,today] of [['2026-10-24T22:30:00Z','2026-10-25'],['2026-10-25T23:30:00Z','2026-10-26'],['2026-12-31T23:30:00Z','2027-01-01']] as const) {
      now=Date.parse(clock)
      assert.equal((await r.read<DeadlineHistory>(path)).today,today,'winter fall DST and year boundary use Stockholm civil date')
    }
  } finally { if(originalTZ===undefined)delete process.env.TZ;else process.env.TZ=originalTZ; await r.cleanup() }
})

test('deadline validation and unconfigured issuer subject authority fail closed', { timeout:180000 }, async () => {
  for (const owner of ['missing','wrong-issuer','wrong-subject'] as const) {
    const r=await reminderFixture({owner})
    try {
      const v=await r.create<Vehicle>('/v1/vehicles',van),path=`/v1/vehicles/${v.id}/deadlines`
      assert.equal((await r.request(path,'POST',{...insuranceInput(),isAdmin:true,entryActor:r.owner.email,actorSubject:r.owner.id})).status,403,'missing or mismatched trusted issuer and subject cannot grant authority')
      assert.equal((await r.read<DeadlineHistory>(path)).canMaintain,false,'capability display fails closed')
    } finally { await r.cleanup() }
  }
  const r=await reminderFixture()
  try {
    const v=await r.create<Vehicle>('/v1/vehicles',van),path=`/v1/vehicles/${v.id}/deadlines`, input=insuranceInput()
    for(const change of [{deadline:'2026-02-30'},{startDate:'2027-01-01'},{premium:'1.001'},{premium:'-1'},{premium:'1e3'},{currency:'EUR'},{policyNumber:''},{company:' '}]) assert.equal((await r.request(path,'POST',{...input,facts:{...input.facts,...change}})).status,400,'invalid policy facts dates and SEK amounts are refused')
    assert.equal((await r.read<DeadlineHistory>(path)).insurance.records.length,0,'invalid input cannot fabricate saved state')
  } finally { await r.cleanup() }
})
