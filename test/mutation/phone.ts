import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { phoneIdentity } from '../support/phoneIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'
import { migrations } from '../../src/main/db/migrations'

const browser = 'test/e2e/phone.ts', http = 'test/integration/phoneAssignment.ts'
type Change = { file: string; before: string; after: string }
type Plan = { id: string; changes: Change[]; test: string; pattern: string; failure: string }
const ui = 'src/phone/main.tsx', route = 'src/service/phoneAssignment.ts'
const movement = 'await appendUnitMovement(tx, id, input.toProjectId, input.movement, actor, person, now)'
const plans: Plan[] = [
 { id: 'decoded-exact-identity', changes: [{file:'src/phone/Camera.tsx',before:'callback.current(result.data)',after:"callback.current('HTTP-12')"}],test:browser,pattern:'^several exact QR',failure:'camera must resolve the selected exact Serial/ID' },
 { id: 'project-first', changes: [{file:ui,before:'disabled={!project || busy || !!pending.current}',after:'disabled={busy || !!pending.current}'}],test:browser,pattern:'^phone website signs',failure:'Expected: disabled' },
 { id: 'transfer-confirmation',changes:[{file:ui,before:'if (unit.assignedProjectId !== null && !confirmed)',after:'if (false)'}],test:browser,pattern:'^phone website signs',failure:'Confirm the cross-project transfer first.' },
 { id: 'no-false-offline-success',changes:[{file:ui,before:'setMessage(e instanceof ServiceFailure ? e.message',after:"setMessage(true ? 'Assignment saved. Ready for next scan.' : e instanceof ServiceFailure ? e.message"}],test:browser,pattern:'^offline, rolled-back',failure:'offline save cannot show success' },
 { id: 'stable-uncertain-retry',changes:[{file:ui,before:"'POST', pending.current)",after:"'POST', { ...pending.current!, movement: { ...pending.current!.movement, requestId: crypto.randomUUID() } })"}],test:browser,pattern:'^offline, rolled-back',failure:'uncertain retry must complete the one saved assignment' },
 { id: 'stale-source-revision',changes:[{file:route,before:'assertUnitSource(unit, input.movement)',after:'void unit'},{file:'src/service/unitStayOperations.ts',before:'if (event.expectedRevision !== history.revision || event.fromProjectId !== source)',after:'if (false)'}],test:browser,pattern:'^two actual staff',failure:'Conflict.' },
 { id: 'locked-metadata',changes:[{file:route,before:"{ ...unit, status: 'In Use'",after:"{ ...unit, remarks: null, status: 'In Use'"}],test:browser,pattern:'^phone website signs',failure:'phone assignment must preserve concurrent desktop metadata' },
 { id: 'optional-photo-persisted',changes:[{file:route,before:'const refs = input.optionalPhotoRef &&',after:'const refs = false &&'}],test:browser,pattern:'^several exact QR',failure:'ordinary optional original must save with assignment' },
 { id: 'optional-photo-exists',changes:[{file:route,before:'if (input.optionalPhotoRef && (!photos || !await photos.read(input.optionalPhotoRef)))',after:'if (false)'}],test:http,pattern:'^phone HTTP refuses',failure:'phone save cannot claim optional evidence whose original bytes do not exist' },
 { id: 'auth-before-body',changes:[{file:'src/service/server.ts',before:'if (!entryActor)',after:"if (!entryActor && operation.kind !== 'phone.assignment')"}],test:http,pattern:'^phone HTTP authenticates',failure:'phone authentication denial must precede body parsing' },
 { id: 'valuable-common-boundary',changes:[{file:route,before:movement,after:'void person'}],test:http,pattern:'^phone HTTP denies',failure:'phone valuable transfer must require a real trusted completed check' },
 { id: 'held-common-boundary',changes:[{file:route,before:movement,after:"if (!await tx.queryOne('SELECT id FROM kit_holds WHERE unit_id = ?', [id])) "+movement}],test:http,pattern:'^phone HTTP denies',failure:'phone held assignment must use trusted hold state, never caller flags' },
 { id: 'pinned-originals',changes:[{file:'src/main/db/repositories/photoObjects.ts',before:'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ?',after:'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ? AND false'}],test:http,pattern:'^phone HTTP denies',failure:'completed kit originals remain owned after phone denials' },
 { id: 'legacy-transfer-atomic',changes:[{file:route,before:'await moveUnits(tx, {',after:'await Promise.resolve({'}],test:browser,pattern:'^offline, rolled-back',failure:'one transfer only; initial creation has movement history' },
 { id: 'camera-release',changes:[{file:'src/phone/Camera.tsx',before:'stream?.getTracks().forEach(t => t.stop())',after:'void stream'}],test:browser,pattern:'^camera permission,',failure:'camera must release every acquired track on page exit or signout' },
 { id: 'same-staff-refresh',changes:[{file:ui,before:'if (activeUser.current !== nextUser) {\n        generation.current++; activeUser.current = nextUser',after:'generation.current++\n      if (activeUser.current !== nextUser) {\n        activeUser.current = nextUser'}],test:'test/e2e/phoneReview.ts',pattern:'^real same-staff Auth',failure:'same-staff refresh must settle the in-flight scan' },
 { id: 'second-read-identity',changes:[{file:ui,before:'if (state.history.unit.id !== matches[0].id || state.history.unit.serialId !== code)',after:'if (false)'}],test:'test/e2e/phoneReview.ts',pattern:'^camera lookup refuses',failure:'camera must reject identity changed by the second public lookup' },
 { id: 'setup-failure-cleanup',changes:[{file:'test/support/phone.ts',before:'await attempt(async () => { rmSync(directory, { recursive: true, force: true }) })',after:'if (!errors.length) await attempt(async () => { rmSync(directory, { recursive: true, force: true }) })'}],test:'test/integration/phoneCleanup.ts',pattern:'^phone setup failure',failure:'setup failure must remove owned TLS/profile/build resources despite remote cleanup failure' }

]
const directory = process.env.DIGINEXT_PHONE_REPORT_DIRECTORY
assert.ok(directory && isAbsolute(directory), 'select a new absolute owned phone report directory')
assert.equal(process.env.DIGINEXT_TEST_CONFIG, '/home/shehanp12/Projects/test/diginext/.env.test.local')
assert.deepEqual(migrations.map(m => m.version), [1,2,3,4,5,6,7,8,9,10,11,12])
const phase = process.env.DIGINEXT_PHONE_PHASE ?? 'baseline'
assert.ok(['baseline','mutate'].includes(phase))
const identity = phoneIdentity(), hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex')
if (phase === 'baseline') { mkdirSync(directory); writeFileSync(join(directory,'input-map.json'),JSON.stringify(identity,null,2)) }
assert.deepEqual(JSON.parse(readFileSync(join(directory,'input-map.json'),'utf8')).inputs, identity.inputs)
const transform = (original: string, change: Change) => { assert.equal(original.split(change.before).length,2,`unique anchor ${change.before}`); return original.replace(change.before,change.after) }
for (const plan of plans) for (const change of plan.changes) transform(readFileSync(change.file,'utf8'),change)
const temporary = mkdtempSync(join(tmpdir(),'diginext25-combined-')), workspace = join(temporary,'source')
const environment = { DIGINEXT_TEST_CONFIG:process.env.DIGINEXT_TEST_CONFIG,DIGINEXT_TEST_FIXTURE_DIRECTORY:join(directory,'fixtures'),TZ:'Europe/Stockholm' }
const run = (name: string,args: string[]) => runHeavyChild({cwd:workspace,directory,name,args,environment,timeout:600000})
const passed = (output: string) => [...output.matchAll(/^✔ (.+?) \([\d.]+ms\)$/gm)].map(m=>m[1])
try {
 copyMutationWorkspace(workspace,identity.inputs)
 if (phase === 'baseline') {
  const report = { identity:identity.inputTreeSha256, checkedRoot:'8bf2037e99fd0d273ed6daa88ee4118f011a0483', scope:'12 fresh local combined cases:3 HTTP+8 browser+1 fixture cleanup; prior5 and checked21 scores not added; Linux controlled camera only', groups:[] as any[],complete:false }
  for (const [name,args,count] of [
   ['types',['--import','tsx','test/support/phoneChecks.ts','--child','types'],0],
   ['bundles',['--import','tsx','test/support/phoneChecks.ts','--child','bundles'],0],
   ['offline',['--import','tsx','test/support/phoneChecks.ts','--child','offline'],0],
   ['phone-http',['--import','tsx','--test',http],3],
   ['phone-browser-and-cleanup',['--import','tsx','--test','--test-concurrency=1',browser,'test/e2e/phoneReview.ts','test/integration/phoneCleanup.ts'],9]
  ] as [string,string[],number][]) {
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   const child=run(name,args)
   const group={name,status:child.result.status,count,qualifiedTitles:passed(child.output),lease:child.lease,logSha256:hash(child.output)}
   report.groups.push(group);writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
   assert.equal(child.result.status,0,`baseline ${name}`)
   if(count){ assert.match(child.output,new RegExp(`tests ${count}\\b`));assert.equal(group.qualifiedTitles.length,count);assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output),false) }
   console.log(`GREEN ${name}: ${count||'checks'}`)
  }
  report.complete=true;writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
 } else {
  const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));assert.equal(baseline.complete,true);assert.equal(baseline.identity,identity.inputTreeSha256)
  assert.equal(existsSync(join(directory,'mutations.json')),false,'preserve every mutation attempt')
  const report={identity:identity.inputTreeSha256,scope:'18 scoped phone and fixture-cleanup critical regressions; only intended public assertions; no whole-app or physical acceptance',mutations:[] as any[],complete:false}
  for(const plan of plans){
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   assert.ok(baseline.groups.some((g:any)=>g.qualifiedTitles.some((title:string)=>new RegExp(plan.pattern).test(title))))
   const originals=plan.changes.map(c=>({change:c,bytes:readFileSync(join(workspace,c.file),'utf8')}))
   for(const {change,bytes} of originals)writeFileSync(join(workspace,change.file),transform(bytes,change))
   try{
    const child=run(plan.id,['--import','tsx','--test',`--test-name-pattern=${plan.pattern}`,plan.test])
    const executed=/tests 1\b/.test(child.output)&&!/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome=child.result.status===124?'timed-out':executed?classifyMutation(child.result,plan.failure):'uncovered'
    report.mutations.push({...plan,executed,outcome,transforms:originals.map(({change,bytes})=>({file:change.file,originalSha256:hash(bytes),transformedSha256:hash(readFileSync(join(workspace,change.file)))})),lease:child.lease,logSha256:hash(child.output)})
    writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));console.log(`${outcome}: ${plan.id}`)
   }finally{for(const {change,bytes} of originals)writeFileSync(join(workspace,change.file),bytes)}
  }
  report.complete=true;writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2))
  assert.equal(report.mutations.every(m=>m.outcome==='killed'),true,'resolve every critical non-equivalent survivor/uncovered/invalid attempt')
 }
 assert.deepEqual(phoneIdentity().inputs,identity.inputs)
} finally { rmSync(temporary,{recursive:true,force:true}) }
