import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'
const http='test/integration/billOriginals.ts',native='test/e2e/billOriginals.ts',operation='src/service/billOriginalOperations.ts',migration='src/main/db/migrations/billOriginals.ts'
type Plan={id:string;file:string;before:string;after:string;test:string;pattern:string;failure:string;equivalentWhenSurvived?:string}
const plans:Plan[]=[
 {id:'inflight-intent-cleanup',file:operation,before:'intent.ready_at === null',after:'false',test:http,pattern:'^original HTTP cleanup preserves an aged',failure:'in-flight original must survive another request old-intent cleanup'},
 {id:'provider-holds-bill-lock',file:operation,before: "try { await store.upload(reference, bytes, BILL_ORIGINAL_MIME[extension]); completionKnown = true }\n      catch (error) {\n        if (error instanceof PrivateObjectUploadError && error.completion !== 'unconfirmed') completionKnown = true\n        throw error\n      }\n      const saved = await db.transaction(async tx => {\n        await tx.query('SELECT id FROM maintenance_bills WHERE id = ? FOR UPDATE', [billId])",after: "const saved = await db.transaction(async tx => {\n        await tx.query('SELECT id FROM maintenance_bills WHERE id = ? FOR UPDATE', [billId])\n        await store.upload(reference, bytes, BILL_ORIGINAL_MIME[extension]); completionKnown = true",test:http,pattern:'^original HTTP slow provider',failure:'bill correction must finish while original provider transport remains held'},
 {id:'attachment-required',file:'src/renderer/src/components/Maintenance.tsx',before:'if (!form || saving) return',after:'if (!form || saving || !originalPath) return',test:native,pattern:'^native bill original can be omitted',failure:'valid bill must save without attachment'},
 {id:'upload-failure-dismissed',file:'src/renderer/src/components/Maintenance.tsx',before:'catch (e) { setSaveError(operationErrorMessage(e)) }',after:'catch (e) { setForm(null) }',test:native,pattern:'^native bill original drop',failure:'failed original upload must retain actionable saved bill state'},
 {id:'independent-http-auth',file:'src/service/server.ts',before:'const entryActor = await getVerifiedEmail(token, options.auth)',after:"const entryActor = operation.kind.startsWith('bill-original.') ? 'forged@example.com' : await getVerifiedEmail(token, options.auth)",test:http,pattern:'^original HTTP rejects',failure:'original HTTP requires independent authentication'},
 {id:'trusted-ipc-auth',file:'src/main/ipc/dataHandlers.ts',before:'const accessToken = await sessions.requireSession(event)',after:"const accessToken = channel.startsWith('bill-original:') ? 'invalid' : await sessions.requireSession(event)",test:native,pattern:'^native bill original denies',failure:'original IPC requires trusted live session before file access'},
 {id:'vehicle-ownership',file:operation,before:'WHERE id = ? AND vehicle_id = ?',after:'WHERE id = ? AND (vehicle_id = ? OR true)',test:http,pattern:'^original HTTP rejects',failure:'bill original must be vehicle owned'},
 {id:'untrusted-reference',file:operation,before:"Object.keys(input).some(k => !['extension', 'dataBase64'].includes(k))",after:'false',test:http,pattern:'^original HTTP rejects',failure:'unsupported or untrusted original must be rejected'},
 {id:'format-signature',file:operation,before:"!(extension === '.pdf' ? bytes.subarray(0, 5).toString('ascii') === '%PDF-' : matchesImageFormat(bytes, extension))",after:'false',test:http,pattern:'^original HTTP rejects',failure:'unsupported or untrusted original must be rejected'},
 {id:'oversize-upload',file:operation,before:'bytes.length > MAX_PHOTO_BYTES',after:'false',test:http,pattern:'^original HTTP rejects',failure:'oversize original must be refused'},
 {id:'replacement-accepted',file:operation,before:'prior.sha256 !== sha256 || prior.extension !== extension',after:'false',test:http,pattern:'^original HTTP preserves',failure:'original cannot be silently replaced',equivalentWhenSurvived:'Equivalent within the critical original-preservation scope: confirm() independently checks retained bytes against the incoming SHA-256 and rejects different content with HTTP409; the immutable unique bill row cannot be rewritten. The executed public case still rejects replacement and retains exact bytes/audit through moves and correction. Diagnostic wording is not scored as a kill.'},
 {id:'original-byte-rewrite',file:operation,before:"dataBase64: bytes.toString('base64')",after:"dataBase64: Buffer.from(bytes).reverse().toString('base64')",test:http,pattern:'^original HTTP preserves',failure:'PDF original must preserve exact bytes'},
 {id:'provider-upload-false-success',file:'src/service/privateObjects.ts',before:"if (result.error) {",after:'if (false) {',test:http,pattern:'^original HTTP real provider',failure:'provider upload rejection cannot report saved original'},
 {id:'provider-read-false-empty',file:operation,before:"throw new RequestError('Original bill could not be read intact. Try again or contact support.', 409)",after:'return null',test:http,pattern:'^original HTTP real provider',failure:'provider read rejection must remain an explicit failure'},
 {id:'attached-object-cleanup',file:operation,before:"if (await tx.queryOne('SELECT bill_id FROM bill_originals WHERE reference = ?', [key]))",after:'if (false)',test:http,pattern:'^original HTTP preserves',failure:'committed original must survive owned cleanup'},
 {id:'cleanup-intent-erased',file:operation,before:'await store.remove(key)',after:'await store.remove(key).catch(() => {})',test:http,pattern:'^original HTTP real provider',failure:'failed cleanup must retain recovery intent rather than claim orphan removed'},
 {id:'photo-backdoor',file:'src/service/photoStore.ts',before:"reference.startsWith('bill-original-') || ",after:'',test:http,pattern:'^original HTTP rejects',failure:'generic photo reads cannot expose bill originals'},
 {id:'original-integrity',file:operation,before:'digest(bytes) !== row.sha256',after:'false',test:http,pattern:'^original HTTP real provider',failure:'corrupt original bytes must not be returned as intact evidence'},
 {id:'immutable-original-metadata',file:migration,before:'immutable_bill_original BEFORE UPDATE OR DELETE',after:'immutable_bill_original BEFORE DELETE',test:http,pattern:'^original HTTP real provider',failure:'original metadata must reject silent rewrite'},
 {id:'original-rls',file:migration,before:'ALTER TABLE bill_originals ENABLE ROW LEVEL SECURITY;',after:'-- original RLS removed',test:http,pattern:'^migration10',failure:'original tables require deliberate RLS'},
 {id:'original-acl',file:migration,before:'REVOKE ALL ON bill_originals FROM PUBLIC, anon, authenticated;',after:'-- original ACL removed',test:http,pattern:'^migration10',failure:'original table client ACL must be revoked'},
 {id:'cleanup-sequence-acl',file:migration,before:'REVOKE ALL ON SEQUENCE bill_original_cleanup_id_seq FROM PUBLIC, anon, authenticated;',after:'-- cleanup sequence ACL removed',test:http,pattern:'^migration10',failure:'original cleanup sequence ACL must be revoked'},
 {id:'original-restrictive-policy',file:migration,before:'ON bill_originals AS RESTRICTIVE FOR ALL',after:'ON bill_originals AS PERMISSIVE FOR ALL',test:http,pattern:'^migration10',failure:'restrictive original RLS must deny accidental permissive policy'}
]
const directory=resolve(process.env.DIGINEXT_ORIGINAL_REPORT_DIRECTORY??'output/testing/ticket18/qualification'),phase=process.env.DIGINEXT_ORIGINAL_PHASE??'all'
assert.ok(['all','baseline','mutate'].includes(phase))
const identity=sourceIdentity(),hash=(v:string|Buffer)=>createHash('sha256').update(v).digest('hex')
for(const p of plans)assert.equal(readFileSync(p.file,'utf8').split(p.before).length,2,`unique mutation anchor ${p.id}`)
if(phase!=='mutate'){mkdirSync(directory);writeFileSync(join(directory,'input-map.json'),JSON.stringify(identity,null,2))}
const frozen=mkdtempSync(join(tmpdir(),'diginext18-qualification-')),workspace=join(frozen,'source')
const environment={DIGINEXT_TEST_CONFIG:'/home/shehanp12/Projects/test/diginext/.env.test.local',DIGINEXT_TEST_FIXTURE_DIRECTORY:join(directory,'fixtures'),TZ:'Europe/Stockholm',PATH:'/home/shehanp12/.cache/diginext-test-tools/usr/bin:'+process.env.PATH}
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY,{recursive:true})
const run=(name:string,files:string[],pattern?:string)=>runHeavyChild({cwd:workspace,directory,name,environment,timeout:600000,args:['-e',`const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`,JSON.stringify(['--import','tsx','--test','--test-concurrency=1',...(pattern?[`--test-name-pattern=${pattern}`]:[]),...files])]})
try{
 copyMutationWorkspace(workspace,identity.inputs)
 if(phase!=='mutate'){
  const groups=[{name:'original-http',count:6,files:[http]},{name:'original-native',count:4,files:[native]},{name:'maintenance17-regression',count:11,files:['test/integration/maintenance.ts','test/e2e/maintenance.ts']},{name:'upgrades-and-photo-boundary',count:14,files:['test/integration/postgresUpgrades.ts','test/e2e/postgresUpgrades.ts','test/integration/photoService.ts']}]
  const report={identity:identity.inputTreeSha256,groups:[]as unknown[],complete:false}
  for(const group of groups){assert.deepEqual(sourceIdentity().inputs,identity.inputs);const c=run(group.name,group.files);report.groups.push({...group,status:c.result.status,lease:c.lease,logSha256:hash(c.output)});writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2));assert.equal(c.result.status,0,`baseline ${group.name}`);assert.match(c.output,new RegExp(`tests ${group.count}\\b`));assert.equal(/(?:skipped|cancelled) [1-9]/.test(c.output),false);console.log(`GREEN ${group.name} ${group.count}`)}
  report.complete=true;writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
 }
 if(phase!=='baseline'){
  const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));assert.equal(baseline.complete,true);assert.equal(baseline.identity,identity.inputTreeSha256)
  const report={identity:identity.inputTreeSha256,scope:'Ticket18 original bill critical rules; hand-seeded, not whole repository',mutations:[]as unknown[],complete:false}
  for(const p of plans){assert.deepEqual(sourceIdentity().inputs,identity.inputs);const path=join(workspace,p.file),before=readFileSync(path,'utf8');writeFileSync(path,before.replace(p.before,p.after));try{const c=run(p.id,[p.test],p.pattern),executed=/tests 1\b/.test(c.output)&&!/(?:skipped|cancelled) [1-9]/.test(c.output);const observedOutcome=c.result.status===124?'timed-out':executed?classifyMutation(c.result,p.failure):'uncovered';const outcome=observedOutcome==='survived'&&p.equivalentWhenSurvived?'equivalent':observedOutcome;report.mutations.push({...p,outcome,observedOutcome,executed,originalSha256:hash(before),transformedSha256:hash(readFileSync(path)),logSha256:hash(c.output),lease:c.lease});writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));console.log(`${outcome}: ${p.id}`)}finally{writeFileSync(path,before)}}
  report.complete=true;writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));assert.ok(report.mutations.every(m=>['killed','equivalent'].includes(Reflect.get(m as object,'outcome'))),'every non-equivalent critical mutant must have intended assertion kill')
 }
 assert.deepEqual(sourceIdentity().inputs,identity.inputs)
}finally{rmSync(frozen,{recursive:true,force:true})}
