import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,isAbsolute } from 'node:path'
import { phoneIdentity } from '../support/phoneIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

type Plan={id:string;file:string;before:string;after:string;test:string;pattern:string;failure:string}
const browser='test/e2e/phoneTargetedRead.ts',http='test/integration/valuableRead.ts',main='src/phone/main.tsx',kit='src/phone/KitMovement.tsx',service='src/service/valuableOperations.ts'
const target='execute: (db) => getValuableUnit(db, id, now)'
const plans:Plan[]=[
 {id:'scan-fleet-fallback',file:main,before:'const state = await request<ValuableUnit>(`valuable-units/${matches[0].id}`)',after:"const state = (await request<ValuableUnit[]>('valuable-units')).find(s => s.history.unit.id === matches[0].id)!",test:browser,pattern:'^positive camera',failure:'target-only camera scan and explicit kit refresh must not read the full fleet'},
 {id:'refresh-fleet-fallback',file:kit,before:'const current = await request<ValuableUnit>(root)',after:"const current = (await request<ValuableUnit[]>('valuable-units')).find(s => s.history.unit.id === unit.id)!",test:browser,pattern:'^positive camera',failure:'target-only camera scan and explicit kit refresh must not read the full fleet'},
 {id:'target-id-isolation',file:service,before:target,after:'execute: (db) => getValuableUnit(db, 1, now)',test:http,pattern:'^targeted valuable HTTP',failure:'targeted read must isolate the second requested unit'},
 {id:'target-auth-boundary',file:'src/service/server.ts',before:'if (!entryActor) {',after:"if (!entryActor && operation.kind !== 'valuable.get') {",test:http,pattern:'^targeted valuable HTTP',failure:'targeted read must independently authenticate'},
 {id:'missing-target-fallback',file:service,before:target,after:'execute: async (db) => { try { return await getValuableUnit(db, id, now) } catch { return (await readValuableUnits(db, now))[0] } }',test:http,pattern:'^targeted valuable HTTP',failure:'missing target must remain404 without a fleet fallback'},
 {id:'target-originals-holds',file:service,before:target,after:'execute: async (db) => ({ ...await getValuableUnit(db, id, now), checks: [], holds: [] })',test:http,pattern:'^targeted valuable HTTP',failure:'targeted read retains current revision original checks and hold'},
 {id:'scan-second-state-identity',file:main,before:'state.history.unit.id !== matches[0].id || state.history.unit.serialId !== code',after:'false',test:'test/e2e/phoneReview.ts',pattern:'^camera lookup refuses',failure:'camera must reject identity changed by the second public lookup'},
 {id:'refresh-second-state-identity',file:kit,before:'current.history.unit.id !== unit.id || current.history.unit.serialId !== unit.serialId',after:'false',test:browser,pattern:'^targeted refresh failures',failure:'target refresh must reject a genuinely renamed serial'},
 {id:'refresh-current-checklist',file:kit,before:'onSaved(current); reset();',after:'onSaved(state); reset();',test:browser,pattern:'^positive camera',failure:'refresh must display the current targeted checklist'}
]
const directory=process.env.DIGINEXT_TARGETED_READ_REPORT_DIRECTORY
assert.ok(directory&&isAbsolute(directory),'select a new absolute owned targeted-read report directory')
assert.equal(process.env.DIGINEXT_TEST_CONFIG,'/home/shehanp12/Projects/test/diginext/.env.test.local')
const phase=process.env.DIGINEXT_TARGETED_READ_PHASE??'baseline';assert.ok(['baseline','mutate'].includes(phase))
const identity=phoneIdentity(),hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
if(phase==='baseline'){mkdirSync(directory);writeFileSync(join(directory,'input-map.json'),JSON.stringify(identity,null,2))}
assert.deepEqual(JSON.parse(readFileSync(join(directory,'input-map.json'),'utf8')).inputs,identity.inputs)
const transform=(source:string,plan:Plan)=>{assert.equal(source.split(plan.before).length,2,`unique transform ${plan.id}`);return source.replace(plan.before,plan.after)}
for(const plan of plans)transform(readFileSync(plan.file,'utf8'),plan)
const temp=mkdtempSync(join(tmpdir(),'diginext26-target-read-')),workspace=join(temp,'source')
const environment={DIGINEXT_TEST_CONFIG:process.env.DIGINEXT_TEST_CONFIG,DIGINEXT_TEST_FIXTURE_DIRECTORY:join(directory,'fixtures'),TZ:'Europe/Stockholm',PATH:`/home/shehanp12/.cache/diginext-test-tools/usr/bin:${process.env.PATH}`}
const run=(name:string,args:string[])=>runHeavyChild({cwd:workspace,directory,name,args,environment,timeout:600000})
const titles=(output:string)=>[...output.matchAll(/^✔ (.+?) \([\d.]+ms\)$/gm)].map(m=>m[1])
try{
 copyMutationWorkspace(workspace,identity.inputs)
 if(phase==='baseline'){
  const report={identity:identity.inputTreeSha256,scope:'26 fresh affected cases:2 targeted browser+1 target HTTP+8 valuable26+7 unknown28+8 ordinary/Auth25. Types and temporary3 bundles fresh; prior unrelated results not added.',groups:[] as any[],complete:false}
  for(const [name,args,count] of [
   ['types',['--import','tsx','test/support/phoneChecks.ts','--child','types'],0],
   ['bundles',['--import','tsx','test/support/phoneChecks.ts','--child','bundles'],0],
   ['target-http',['--import','tsx','--test',http],1],
   ...([['target-browser',browser,2],['valuable','test/e2e/phoneValuable.ts',8],['unknown','test/e2e/unknownCode.ts',7],['ordinary','test/e2e/phone.ts',6],['identity','test/e2e/phoneReview.ts',2]] as [string,string,number][]).map(([name,file,count])=>[name,['--import','tsx','test/support/phoneKitChecks.ts','--native-child',file],count])
  ] as [string,string[],number][]){
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   const child=run(name,args),qualifiedTitles=titles(child.output)
   report.groups.push({name,status:child.result.status,count,qualifiedTitles,lease:child.lease,logSha256:hash(child.output)})
   writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2));console.log(`${name}: ${child.result.status}`)
   assert.equal(child.result.status,0,`targeted-read baseline ${name}`)
   if(count){assert.equal(qualifiedTitles.length,count);assert.match(child.output,new RegExp(`tests ${count}\\b`));assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output),false)}
  }
  report.complete=true;writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
 }else{
  const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));assert.equal(baseline.complete,true);assert.equal(baseline.identity,identity.inputTreeSha256)
  assert.equal(existsSync(join(directory,'mutations.json')),false,'preserve every mutation attempt')
  const report={identity:identity.inputTreeSha256,scope:'9 fresh targeted-read critical regressions; intended public assertions only; no latency or device claim',mutations:[] as any[],complete:false}
  for(const plan of plans){
   assert.deepEqual(phoneIdentity().inputs,identity.inputs)
   assert.ok(baseline.groups.some((g:any)=>g.qualifiedTitles.some((title:string)=>new RegExp(plan.pattern).test(title))))
   const path=join(workspace,plan.file),original=readFileSync(path,'utf8');writeFileSync(path,transform(original,plan))
   try{
    const args=plan.test===http?['--import','tsx','--test',`--test-name-pattern=${plan.pattern}`,plan.test]:['--import','tsx','test/support/phoneKitChecks.ts','--native-child',`--test-name-pattern=${plan.pattern}`,plan.test]
    const child=run(plan.id,args),executed=/tests 1\b/.test(child.output)&&!/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome=child.result.status===124?'timed-out':executed?classifyMutation(child.result,plan.failure):'uncovered'
    report.mutations.push({...plan,executed,outcome,originalSha256:hash(original),transformedSha256:hash(readFileSync(path)),lease:child.lease,logSha256:hash(child.output)})
    writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));console.log(`${outcome}: ${plan.id}`)
   }finally{writeFileSync(path,original)}
  }
  report.complete=true;writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));assert.ok(report.mutations.every(m=>m.outcome==='killed'),'resolve every critical survivor or unqualified result')
 }
 assert.deepEqual(phoneIdentity().inputs,identity.inputs)
}finally{rmSync(temp,{recursive:true,force:true})}
