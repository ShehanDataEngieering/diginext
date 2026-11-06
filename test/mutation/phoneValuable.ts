import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { phoneIdentity } from '../support/phoneIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

type Change = { file: string; before: string; after: string }
type Plan = { id: string; change: Change; pattern: string; failure: string; test?: string }
const ui = 'src/phone/KitMovement.tsx', browser = 'test/e2e/phoneValuable.ts'
const plans: Plan[] = [
 { id: 'valuable-camera-branch', change: { file:'src/phone/main.tsx',before:'setKit(state.valuable ? state : null)',after:'setKit(null)' },pattern:'^camera-scanned valuable',failure:'valuable camera scan must offer real kit evidence capture' },
 { id: 'submitted-overview-original',change:{file:ui,before:'photoRefs: files.map(f => uploaded.current.get(f)!)',after:'photoRefs: []'},pattern:'^phone valuable outgoing',failure:'real kit save must confirm evidence and movement' },
 { id: 'submitted-component-status',change:{file:ui,before:"status: answers[component] ?? 'unchecked'",after:"status: 'unchecked'"},pattern:'^phone valuable outgoing',failure:'real kit save must confirm evidence and movement' },
 { id: 'submitted-clear-overview',change:{file:ui,before:'overviewConfirmed: overview,',after:'overviewConfirmed: false,'},pattern:'^phone valuable outgoing',failure:'real kit save must confirm evidence and movement' },
 { id: 'kit-transfer-confirmation',change:{file:ui,before:'if (!pending.current && !returning && unit.assignedProjectId !== null && !confirmed)',after:'if (false)'},pattern:'^phone valuable outgoing',failure:'Confirm the cross-project transfer first.' },
 { id: 'stable-kit-receipt',change:{file:ui,before:"'POST', pending.current)",after:"'POST', { ...pending.current!, movement: { ...pending.current!.movement, requestId: crypto.randomUUID() } })"},pattern:'^valuable partial uploads',failure:'uncertain kit retry must confirm the one committed receipt' },
 { id: 'acknowledged-original-retained',change:{file:ui,before:'if (uploaded.current.has(file)) continue',after:'if (false) continue'},pattern:'^valuable partial uploads',failure:'partial upload retry must retain the first acknowledged original reference' },
 { id: 'no-false-kit-success',change:{file:'src/phone/main.tsx',before:'onError={fail}',after:"onError={() => setMessage('Kit movement and evidence saved. Ready for next scan.')}"},pattern:'^valuable partial uploads',failure:'partial upload cannot fabricate movement success' },
 { id: 'ordinary-reviewer-ui',change:{file:ui,before:'capabilities?.canReview &&',after:'capabilities &&'},pattern:'^ordinary staff record',failure:'ordinary account must not gain exception approval' },
 { id: 'physical-return-permitted',change:{file:ui,before:'      if (!pending.current) {',after:"      if (returning && !files.length) throw new ServiceFailure(409, 'Overview required even on physical return')\n      if (!pending.current) {"},pattern:'^ordinary staff record',failure:'incomplete physical return must be saved with hold' },
 { id: 'current-checklist-capture',change:{file:ui,before:'checklistVersion: state.checklist.version,',after:'checklistVersion: 0,'},pattern:'^phone valuable outgoing',failure:'real kit save must confirm evidence and movement' },
 { id: 'reasoned-reviewer-exception',change:{file:ui,before:'exceptionReason: exception ? reason.trim() : null',after:'exceptionReason: null'},pattern:'^reviewer phone exceptions',failure:'real kit save must confirm evidence and movement' },
 { id: 'normalized-exception-receipt',change:{file:ui,before:'exceptionReason: exception ? reason.trim() : null',after:'exceptionReason: exception ? reason : null'},pattern:'^review spaced',failure:'trimmed reviewer reason must confirm its actual saved receipt' },
 { id: 'reset-physical-return-mode',change:{file:ui,before:'setReturning(false); pending.current = null;',after:'pending.current = null;'},pattern:'^review return mode',failure:'authoritative refresh must clear previous return mode' },
 { id: 'captured-checklist-display',change:{file:ui,before:'Checklist version {check.checklist.version}',after:'Checklist version {state.checklist.version}'},pattern:'^phone valuable outgoing',failure:'historical phone check must show captured checklist version' },
 { id: 'trusted-hold-boundary',change:{file:'src/service/kitChecks.ts',before:'if (toProjectId !== null) await assertNoKitHold(db, unit.id)',after:'void toProjectId'},test:'test/integration/valuableMovements.ts',pattern:'^complete kit outgoing transfer return',failure:'a fresh complete check cannot automatically clear a hold' },
 { id: 'pinned-kit-original',change:{file:'src/main/db/repositories/photoObjects.ts',before:'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ?',after:'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ? AND false'},test:'test/integration/valuableMovements.ts',pattern:'^complete kit outgoing transfer return',failure:'completed kit evidence owns original photos indefinitely' }
]
const directory = process.env.DIGINEXT_PHONE_KIT_REPORT_DIRECTORY
assert.ok(directory && isAbsolute(directory), 'select a fresh absolute phone-kit report directory')
assert.equal(process.env.DIGINEXT_TEST_CONFIG, '/home/shehanp12/Projects/test/diginext/.env.test.local')
const phase = process.env.DIGINEXT_PHONE_KIT_PHASE ?? 'baseline'
assert.ok(['baseline','mutate'].includes(phase))
const identity = phoneIdentity(), hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
if (phase === 'baseline') { mkdirSync(directory); writeFileSync(join(directory,'input-map.json'),JSON.stringify(identity,null,2)) }
assert.deepEqual(JSON.parse(readFileSync(join(directory,'input-map.json'),'utf8')).inputs,identity.inputs)
const transform = (source: string, change: Change) => { assert.equal(source.split(change.before).length,2,`unique transform ${change.before}`); return source.replace(change.before,change.after) }
for (const plan of plans) transform(readFileSync(plan.change.file,'utf8'),plan.change)
const temporary = mkdtempSync(join(tmpdir(),'diginext26-qualification-')), workspace = join(temporary,'source')
const environment = { DIGINEXT_TEST_CONFIG:process.env.DIGINEXT_TEST_CONFIG,DIGINEXT_TEST_FIXTURE_DIRECTORY:join(directory,'fixtures'),TZ:'Europe/Stockholm', PATH:`/home/shehanp12/.cache/diginext-test-tools/usr/bin:${process.env.PATH}` }
const run = (name: string,args: string[]) => runHeavyChild({cwd:workspace,directory,name,args,environment,timeout:600000})
const titles = (output: string) => [...output.matchAll(/^✔ (.+?) \([\d.]+ms\)$/gm)].map(m=>m[1])
try {
 copyMutationWorkspace(workspace,identity.inputs)
 if (phase === 'baseline') {
  const report = {identity:identity.inputTreeSha256,scope:'8 fresh Ticket26 website/native journeys; 12 fresh preserved Ticket25 regressions; 3 existing-correct kit HTTP characterizations. No historical counts added. Controlled Linux camera only.',groups:[] as any[],complete:false}
  for(const [name,args,count] of [
   ['types',['--import','tsx','test/support/phoneChecks.ts','--child','types'],0],
   ['bundles',['--import','tsx','test/support/phoneChecks.ts','--child','bundles'],0],
   ['offline',['--import','tsx','test/support/phoneChecks.ts','--child','offline'],0],
   ['http',['--import','tsx','--test','--test-concurrency=1','test/integration/phoneAssignment.ts','test/integration/valuableMovements.ts'],6],
   ['website-native',['--import','tsx','test/support/phoneKitChecks.ts','--native-child',browser,'test/e2e/phone.ts','test/e2e/phoneReview.ts','test/integration/phoneCleanup.ts'],17]
  ] as [string,string[],number][]){
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   const child=run(name,args),qualifiedTitles=titles(child.output)
   report.groups.push({name,status:child.result.status,count,qualifiedTitles,lease:child.lease,logSha256:hash(child.output)})
   writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2)); console.log(`${name}: ${child.result.status}`)
   assert.equal(child.result.status,0,`baseline ${name}`)
   if(count){assert.equal(qualifiedTitles.length,count);assert.match(child.output,new RegExp(`tests ${count}\\b`));assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output),false)}
  }
  report.complete=true;writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
 } else {
  const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));assert.equal(baseline.complete,true);assert.equal(baseline.identity,identity.inputTreeSha256)
  assert.equal(existsSync(join(directory,'mutations.json')),false,'preserve every attempt')
  const report={identity:identity.inputTreeSha256,scope:'17 critical website and composed hold/original retention regressions. Intended assertions only.',mutations:[] as any[],complete:false}
  for(const plan of plans){
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   assert.ok(baseline.groups.some((g:any)=>g.qualifiedTitles.some((title:string)=>new RegExp(plan.pattern).test(title))))
   const path=join(workspace,plan.change.file),original=readFileSync(path,'utf8')
   writeFileSync(path,transform(original,plan.change))
   try{
    const args = plan.test ? ['--import','tsx','--test',`--test-name-pattern=${plan.pattern}`,plan.test] : ['--import','tsx','test/support/phoneKitChecks.ts','--native-child',`--test-name-pattern=${plan.pattern}`,browser]
    const child=run(plan.id,args)
    const executed=/tests 1\b/.test(child.output)&&!/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome=child.result.status===124?'timed-out':executed?classifyMutation(child.result,plan.failure):'uncovered'
    report.mutations.push({...plan,executed,outcome,originalSha256:hash(original),transformedSha256:hash(readFileSync(path)),lease:child.lease,logSha256:hash(child.output)})
    writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));console.log(`${outcome}: ${plan.id}`)
   }finally{writeFileSync(path,original)}
  }
  report.complete=true;writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2))
  assert.equal(report.mutations.every(m=>m.outcome==='killed'),true,'resolve every non-equivalent survivor or unqualified result')
 }
 assert.deepEqual(phoneIdentity().inputs,identity.inputs)
}finally{rmSync(temporary,{recursive:true,force:true})}
