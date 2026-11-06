import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,isAbsolute} from 'node:path'
import {sourceIdentity} from './sourceIdentity'
const directory=process.env.DIGINEXT_KIT_ORDERED_DIRECTORY
assert.ok(directory&&isAbsolute(directory))
const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8'}).trim()
const hash=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
const checked='38f57849c47bafefeab04009920d05095101e517',checkpoint='14a58a48c957186be5f34279f33cc0791ca89555'
assert.equal(git('branch','--show-current'),'feat/ticket-22-review-holds-and-evidence-corrections')
const identity=sourceIdentity(),frozen=read(join(directory,'source.json'))
assert.deepEqual(identity.inputs,frozen.inputs,'Working source must equal the frozen accepted composition.')
for(const [path,digest] of Object.entries(identity.inputs))assert.equal(hash(execFileSync('git',['show',':'+path])),digest,'Exact staged input: '+path)
assert.equal(hash(readFileSync('/home/shehanp12/Projects/test/diginext/output/testing/coordination/ticket30-integration/delivery.json')),'6c13b9db914771efcaa46806e4ebef50d071fcd28bda77c5196f3508d351eb77')
const text=(path:string)=>readFileSync(path,'utf8')
const root=(path:string)=>execFileSync('git',['show',checked+':'+path],{encoding:'utf8'})
for(const path of git('ls-tree','-r','--name-only',checked,'--','src/main/db/migrations','src/main/db/schema.ts').split('\n')){
 if(path==='src/main/db/migrations/index.ts')continue
 assert.equal(text(path),root(path),'Released1-13 migration or engine remains exact: '+path)
}
const registry=text('src/main/db/migrations/index.ts').replace("import { addKitReviews } from './kitReviews'\n",'').replace(",\n  { version: 14, name: 'immutable private kit review releases and check corrections', up: addKitReviews }",'')
assert.equal(registry,root('src/main/db/migrations/index.ts'),'Only actual14 appended after actual13.')
for(const path of ['src/service/userOperations.ts','src/service/reminderAuthority.ts','src/service/userManagement.ts','src/service/reminderAuthorityOperations.ts','src/service/phoneAssignment.ts','src/phone/api.ts','src/phone/main.tsx','src/phone/KitMovement.tsx','src/phone/photoUpload.ts','phone.vite.config.ts'])assert.equal(text(path),root(path),'Checked account and phone semantics remain exact: '+path)
assert.equal(text('src/service/kitAuthority.ts'),execFileSync('git',['show',checkpoint+':src/service/kitAuthority.ts'],{encoding:'utf8'}),'Checked kit outcome guard with existing22 current-actor helper remains exact.')
const baseline=read(join(directory,'baseline.json')),fresh=read(join(directory,'mutations-fresh.json')),reuse=read(join(directory,'reuse-proof.json'))
assert.equal(baseline.inputTreeSha256,identity.inputTreeSha256);assert.equal(fresh.inputTreeSha256,identity.inputTreeSha256);assert.equal(reuse.inputTreeSha256,identity.inputTreeSha256)
assert.equal(baseline.freshCases,9);assert.equal(baseline.reusedCases,31);assert.equal(baseline.distinctCases,40)
const caseReuse=read(join(directory,'case-reuse.json'));assert.equal(caseReuse.inputTreeSha256,identity.inputTreeSha256);assert.equal(caseReuse.retained.length,31)
assert.equal(baseline.groups.reduce((n:number,g:{passed:number})=>n+g.passed,0),9)
assert.equal(fresh.outcomes.length,16);assert.equal(reuse.retained.length,17)
for(const entry of [...baseline.groups,...fresh.outcomes]){
 assert.equal(hash(readFileSync(entry.log)),entry.logSha256)
 assert.equal(hash(readFileSync(entry.lease)),entry.leaseSha256)
 const lease=read(entry.lease)
 assert.equal(lease.error,null);assert.equal(lease.signal,null);assert.equal(lease.cleanupVerified,true)
 assert.deepEqual(lease.fixtureManifestsBefore,[]);assert.deepEqual(lease.fixtureManifestsAfter,[])
 if(entry.id){
  assert.equal(entry.outcome,'killed');assert.equal(lease.status,1)
  assert.equal(identity.inputs[entry.file],entry.originalSha256)
  assert.equal(identity.inputs[entry.test],entry.testSha256)
  const original=text(entry.file)
  assert.equal(original.split(entry.before).length-1,1)
  assert.equal(hash(original.replace(entry.before,entry.after)),entry.mutatedSha256)
  assert.equal(hash(readFileSync(join(directory,entry.id+'-source.txt'))),entry.mutatedSha256)
  assert.ok(text(entry.log).includes(entry.assertion),'Intended assertion must be present.')
 }else{assert.equal(lease.status,0);assert.equal(entry.passed,entry.count)}
}
for(const artifact of read('output/testing/ticket22/final-readiness.json').artifacts)assert.equal(hash(readFileSync(artifact.path)),artifact.sha256,'Preserved original evidence: '+artifact.path)
assert.equal(hash(readFileSync('/home/shehanp12/Projects/test/diginext/output/testing/coordination/ticket26-integration/delivery.json')),'4114245ee07493f69ab4d7ed1663c4a3a719e8b15fc70a99e9bf1b274b302d7a')
execFileSync('git',['diff','--cached','--check'])
console.log('SAFE SHIP_CHECK: exact working/index '+identity.inputTreeSha256+'; 40 distinct qualified cases (9 fresh +31 scoped retained),16 fresh intended kills and17 original scoped retained kills; released1-13 and checked account/phone guards exact; owned fixtures empty.')
