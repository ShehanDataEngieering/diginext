import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {sourceIdentity} from '../support/sourceIdentity'
import {copyMutationWorkspace} from '../support/mutationWorkspace'
import {runHeavyChild} from '../support/heavyLease'
import {classifyMutation} from '../support/mutationResult'

type Plan={id:string;file:string;before:string;after:string;test:string;pattern:string;assertion:string}
const directory=process.env.DIGINEXT_KIT_ORDERED_DIRECTORY
assert.ok(directory&&isAbsolute(directory),'Select a fresh absolute owned ordered report directory.')
assert.equal(process.env.DIGINEXT_TEST_CONFIG,'/home/shehanp12/Projects/test/diginext/.env.test.local')
mkdirSync(directory,{recursive:true})
const hash=(file:string)=>createHash('sha256').update(readFileSync(file)).digest('hex')
const write=(file:string,value:unknown)=>writeFileSync(join(directory,file),JSON.stringify(value,null,2),{flag:'wx',mode:0o600})
const identity=sourceIdentity(),phase=process.env.DIGINEXT_KIT_ORDERED_PHASE??'baseline'
const execute=(cwd:string,name:string,files:string[],pattern?:string)=>{
 const fixtures=join(directory,name+'-fixtures');mkdirSync(fixtures)
 const args=['--import','tsx','--test','--test-concurrency=1',...(pattern?['--test-name-pattern='+pattern]:[]),...files]
 const native=files.some(f=>f.startsWith('test/e2e/kit')||f==='test/e2e/phoneValuable.ts')
 const child=runHeavyChild({cwd,directory,name,args:native?['-e',"const r=require('node:child_process').spawnSync('xvfb-run',['-a',process.execPath,...process.argv.slice(1)],{stdio:'inherit'});if(r.signal)process.kill(process.pid,r.signal);else process.exit(r.status??1)",'--',...args]:args,timeout:600000,environment:{DIGINEXT_TEST_CONFIG:process.env.DIGINEXT_TEST_CONFIG,DIGINEXT_TEST_FIXTURE_DIRECTORY:fixtures,PATH:'/home/shehanp12/.cache/diginext-test-tools/usr/bin:'+process.env.PATH,TZ:'Europe/Stockholm'}})
 return {...child,logSha256:hash(child.log),leaseSha256:hash(child.evidencePath)}
}
if(phase==='baseline'){
 assert.equal(existsSync(join(directory,'source.json')),false,'Never overwrite qualification evidence.')
 write('source.json',identity)
 const temp=mkdtempSync(join(tmpdir(),'diginext22-ordered-baseline-')),cwd=join(temp,'source')
 try{
  copyMutationWorkspace(cwd,identity.inputs)
  const groups=[
   {name:'targeted-review-http',files:['test/integration/valuableRead.ts','test/integration/kitReviewTargeted.ts'],count:2},
   {name:'targeted-browser',files:['test/e2e/phoneTargetedRead.ts'],count:2},
   {name:'phone-reviewed-release',files:['test/e2e/kitReviewPhone.ts'],count:1},
   {name:'phone-current-version',files:['test/e2e/phoneValuable.ts'],pattern:'^valuable stale checklist',count:1},
   {name:'common-phone-account',files:['test/integration/reminderPhoneComposition.ts'],count:1},
   {name:'native-reviewed-release',files:['test/e2e/kitReview.ts'],pattern:'^reviewer explicitly',count:1},
   {name:'phone-camera-hold',files:['test/e2e/phone.ts'],pattern:'^camera phone saves cannot bypass',count:1}
  ]
  const results: Record<string,unknown>[]=[]
  for(const group of groups){
   const r=execute(cwd,group.name,group.files,group.pattern)
   const passed=Number(/ℹ pass (\d+)/.exec(r.output)?.[1]??/# pass (\d+)/.exec(r.output)?.[1])
   write(group.name+'-result.json',{...group,passed,status:r.result.status,log:r.log,lease:r.evidencePath,logSha256:r.logSha256,leaseSha256:r.leaseSha256})
   assert.equal(r.result.status,0,`Unmodified ${group.name} must pass; inspect its retained log.`)
   assert.equal(passed,group.count,'Every intended distinct case must execute.')
   results.push({...group,passed,log:r.log,lease:r.evidencePath,logSha256:r.logSha256,leaseSha256:r.leaseSha256})
   console.log(group.name+': '+passed+' fresh cases passed')
  }
  assert.deepEqual(sourceIdentity().inputs,identity.inputs,'Frozen baseline source changed.')
  write('baseline.json',{scope:'checked root38 includes26 plus ordered14: 9 fresh affected cases and 31 scoped cases retained from qualification-1 through an independent exact byte/property proof; no broad replay',inputTreeSha256:identity.inputTreeSha256,freshCases:9,reusedCases:31,distinctCases:40,caseReuseProof:join(directory,'case-reuse.json'),groups:results})
 }finally{rmSync(temp,{recursive:true,force:true})}
}else if(phase==='mutate'){
 const accepted=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'))
 assert.equal(accepted.inputTreeSha256,identity.inputTreeSha256,'Require exact accepted composition baseline.')
 const historical=JSON.parse(readFileSync('output/testing/ticket22/qualification-post-review/mutations.json','utf8')).outcomes as Plan[]
 const freshIds=['current-reviewer-required','native-valuableRelease-session','native-valuableCorrect-session','correction-original-ownership','captured-expected-parts-before-return','release-never-clears-new-hold','original-checks-visible']
 const composition='test/integration/kitReviewComposition.ts'
 const plans:Plan[]=historical.filter(p=>freshIds.includes(p.id)).map(p=>{
  if(p.id==='current-reviewer-required')return {...p,test:composition,pattern:'^ordered14 keeps',assertion:'reminder maintenance never grants hold release'}
  if(p.id==='release-never-clears-new-hold')return {...p,test:'test/integration/kitReviewTargeted.ts',pattern:'^targeted reviewed kit',assertion:'targeted new hold survives an identical old release retry'}
  if(p.id==='original-checks-visible')return {...p,test:'test/integration/kitReviewTargeted.ts',pattern:'^targeted reviewed kit',assertion:'targeted corrections preserve independently visible original completed checks'}
  return p
 })
 plans.push(
  {id:'ordered14-registered-after13',file:'src/main/db/migrations/index.ts',before:"  { version: 14, name: 'immutable private kit review releases and check corrections', up: addKitReviews }",after:'',test:'test/integration/kitReviewSchema.ts',pattern:'^ordered1 through14',assertion:'real late14 ledger failure must roll back all14 DDL'},
  {id:'no-effect-inner-denial-releases-outer',file:'src/service/userOperations.ts',before:'if (!mutationStarted && !(error instanceof AccountActionNotApplied))',after:'if (false)',test:'test/integration/reminderComposition.ts',pattern:'^both guards release',assertion:'healthy authorized retry follows a no-effect inner denial'},
  {id:'unknown-reminder-reservation-retained',file:'src/service/reminderAuthority.ts',before:'if (e instanceof AccountActionNotApplied) await db.query',after:'if (true) await db.query',test:composition,pattern:'^ordered14 unknown',assertion:'unknown effect keeps the independent reminder durable hold'},
  {id:'unknown-kit-reservation-retained',file:'src/service/kitAuthority.ts',before:'if (error instanceof AccountActionNotApplied) await settle()',after:'await settle()',test:composition,pattern:'^ordered14 unknown',assertion:'unknown Auth effect cannot release held kit through new route'},
  {id:'correction-current-actor-after-auth-effect',file:'src/service/kitCorrectionOperations.ts',before:'await requireCurrentKitActor(tx, verified)',after:'// regression: stale actor allowed',test:composition,pattern:'^ordered14 completed.*corrections actor',assertion:'completed account effect rejects earlier review actor verification'},
  {id:'release-current-actor-after-auth-effect',file:'src/service/kitAuthority.ts',before:'return !current.changing && current.version === principal.accountVersion',after:'return !current.changing',test:composition,pattern:'^ordered14 completed.*release actor',assertion:'completed account effect rejects earlier review actor verification'},
  {id:'targeted-reviewed-id-isolation',file:'src/service/valuableOperations.ts',before:'execute: (db) => getValuableUnit(db, id, now)',after:'execute: (db) => getValuableUnit(db, 1, now)',test:'test/integration/kitReviewTargeted.ts',pattern:'^targeted reviewed kit',assertion:'targeted review read isolates the second requested unit'},
  {id:'reviewed-refresh-never-fleet',file:'src/phone/KitMovement.tsx',before:'const current = await request<ValuableUnit>(root)',after:"const current = (await request<ValuableUnit[]>('valuable-units')).find(s => s.history.unit.id === unit.id)!",test:'test/e2e/kitReviewPhone.ts',pattern:'^targeted phone refresh',assertion:'phone hold release refresh and reassignment never fall back to full fleet reads'},
  {id:'checked-phone-route-preserved',file:'src/service/server.ts',before:'        ?? resolvePhoneAssignment(request, options.accounts, options.now, photos)',after:'',test:'test/integration/reminderPhoneComposition.ts',pattern:'^composed phone assignments',assertion:'composed phone assignment reaches the same authenticated inventory service'}
 )
 assert.equal(plans.length,16)
 const outcomes: Record<string,unknown>[]=[]
 for(const plan of plans){
  const temp=mkdtempSync(join(tmpdir(),'diginext22-ordered-mutant-')),cwd=join(temp,'source')
  try{
   copyMutationWorkspace(cwd,identity.inputs)
   const path=join(cwd,plan.file),original=readFileSync(path,'utf8')
   assert.equal(original.split(plan.before).length-1,1,'Exact unique site: '+plan.id)
   writeFileSync(path,original.replace(plan.before,plan.after))
   writeFileSync(join(directory,plan.id+'-source.txt'),readFileSync(path),{flag:'wx',mode:0o600})
   const r=execute(cwd,plan.id,[plan.test],plan.pattern)
   const termination=JSON.parse(readFileSync(r.evidencePath,'utf8'))
   const outcome=classifyMutation(r.result,plan.assertion,termination)
   const result={...plan,outcome,termination,originalSha256:identity.inputs[plan.file],testSha256:identity.inputs[plan.test],mutatedSha256:hash(path),log:r.log,lease:r.evidencePath,logSha256:r.logSha256,leaseSha256:r.leaseSha256}
   write(plan.id+'-result.json',result);outcomes.push(result)
   assert.equal(outcome,'killed','Unresolved intended critical mutation: '+plan.id)
   console.log(plan.id+': intended assertion killed')
  }finally{rmSync(temp,{recursive:true,force:true})}
 }
 assert.deepEqual(sourceIdentity().inputs,identity.inputs,'Frozen mutation source changed.')
 write('mutations-fresh.json',{scope:'16 fresh intended executions:7 requalified original22 rules,7 account/ordered/phone composition rules and2 targeted review-read rules. Other17 original kills require separate exact target/test/property proof.',inputTreeSha256:identity.inputTreeSha256,outcomes})
}else throw new Error('Unknown ordered qualification phase.')
