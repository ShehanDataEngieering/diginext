import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { phoneIdentity as sourceIdentity } from '../support/phoneIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

const records='src/service/deadlineOperations.ts', authority='src/service/reminderAuthority.ts', designation='src/service/reminderAuthorityOperations.ts', schema='src/main/db/migrations/reminderRecords.ts'
const http='test/integration/deadlines.ts', permissions='test/integration/reminders.ts', native='test/e2e/insurance.ts', races='test/e2e/reminderRaces.ts'
type Mutant={id:string;file:string;before:string;after:string;test:string;pattern:string;failure:string;occurrences?:number;extra?:{before:string;after:string}[]}
const plans:Mutant[]=[
 {id:'maintainer-check',file:authority,before:'if (!await canMaintainReminders(db, config, principal))',after:'if (false)',test:permissions,pattern:'^reminder authority permits',failure:'ordinary staff cannot maintain records'},
 {id:'owner-subject',file:authority,before:'principal.subject === config.owner.subject',after:'true',test:http,pattern:'^deadline validation',failure:'missing or mismatched trusted issuer and subject cannot grant authority'},
 {id:'designation-permission',file:designation,before:'if (!isReminderOwner(config, principal) || !await canMaintainReminders(',after:'if (false && (!isReminderOwner(config, principal) || !await canMaintainReminders(',test:permissions,pattern:'^reminder authority permits',failure:'ordinary account management cannot appoint maintainers'},
 {id:'designation-atomicity',file:designation,before:'return db.transaction(async tx => {',after:'return (async (tx: DatabaseAdapter) => {',extra:[{before:'    })\n  } }\n}',after:'    })(db)\n  } }\n}'}],test:permissions,pattern:'^reminder authority permits',failure:'late designation fault rolls back membership and audit together'},
 {id:'revocation',file:authority,before:'AND subject = ? AND active',after:'AND subject = ?',occurrences:2,test:permissions,pattern:'^reminder authority permits',failure:'revocation removes reminder authority immediately'},
 {id:'protected-lifecycle',file:authority,before:'if (protectedTarget &&',after:'if (false && protectedTarget &&',test:permissions,pattern:'^reminder authority permits',failure:'ordinary staff cannot reset disable or delete protected reminder accounts'},
 {id:'confirmed-provider-retry',file:authority,before:'if (e instanceof AccountActionNotApplied)',after:'if (false)',test:'test/integration/reminderLifecycle.ts',pattern:'^confirmed provider',failure:'confirmed provider rejection must preserve ordinary account retry'},
 {id:'uncertain-provider-repeat',file:authority,before:'if (e instanceof AccountActionNotApplied)',after:'if (true)',test:'test/integration/reminderComposition.ts',pattern:'^both guards hold',failure:'unknown effect retains the durable reminder reservation'},
 {id:'configuration-loss',file:'src/service/server.ts',before:'await rememberReminderOwner(options.db, options.reminders, principal)',after:'// configured protection persistence omitted',test:'test/integration/reminderLifecycle.ts',pattern:'^reminder protected accounts',failure:'configuration loss cannot reopen takeover of an already protected account'},
 {id:'designation-race',file:designation,extra:[{before:'if(actualVersion.changing || actualVersion.version!==targetVersion.version)',after:'if(false)'}],before:'if (lifecycle?.reservation || (input.active && lifecycle?.unavailable))',after:'if (false)',test:permissions,pattern:'^reminder lifecycle reservations',failure:'pending password reset cannot race designation'},
 {id:'completion-date',file:records,before:'!input.completionDate || input.completionDate > h.today',after:'input.completionDate !== null && input.completionDate > h.today',test:http,pattern:'^deadline retries',failure:'completion needs actual date and a new deadline together'},
 {id:'replacement-deadline',file:records,before:' || input.facts.deadline === current?.facts.deadline',after:'',test:http,pattern:'^deadline retries',failure:'completion needs actual date and a new deadline together'},
 {id:'correction-reason',file:records,before:"if (input.action === 'correct' && !input.reason)",after:'if (false)',test:http,pattern:'^deadline retries',failure:'correction requires a reason'},
 {id:'completion-erasure',file:records,before:"if (input.action === 'correct' && ((input.completionDate === null)",after:"if (false && input.action === 'correct' && ((input.completionDate === null)",test:http,pattern:'^deadline retries',failure:'correction cannot silently erase completion'},
 {id:'prior-history',file:records,before:'rows.filter(r => r.kind === kind).map',after:'rows.filter(r => r.kind === kind).slice(-1).map',test:http,pattern:'^deadline retries',failure:'renewal retains both full policy versions'},
 {id:'stale-save',file:records,before:'if ((current?.revision ?? 0) !== input.expectedRevision)',after:'if (false)',test:http,pattern:'^deadline retries',failure:'distinct stale concurrent requests cannot overwrite an accepted version'},
 {id:'receipt-retry',file:records,before:'if (prior) {',after:'if (false && prior) {',test:http,pattern:'^deadline retries',failure:'identical concurrent requests save once and both succeed'},
 {id:'receipt-changed',file:records,before:'!isDeepStrictEqual(prior.request_payload, input)',after:'false',test:http,pattern:'^deadline retries',failure:'changed request identity is rejected'},
 {id:'wrong-vehicle',file:records,before:'FROM vehicle_deadline_records WHERE vehicle_id = ? ORDER BY revision',after:'FROM vehicle_deadline_records WHERE vehicle_id = ? OR true ORDER BY revision',test:http,pattern:'^deadline retries',failure:'another vehicle cannot expose this insurance history'},
 {id:'verified-actor',file:records,before:'input.action, input.reason, actor, principal!.issuer',after:"input.action, input.reason, 'forged@example.com', principal!.issuer",test:permissions,pattern:'^reminder authority permits',failure:'audit actor is verified rather than supplied'},
 {id:'stockholm-date',file:records,before:"timeZone: 'Europe/Stockholm'",after:"timeZone: 'UTC'",test:http,pattern:'^deadline civil',failure:'civil today must use Stockholm independently of host timezone and DST'},
 {id:'inclusive-days',file:records,before:'(Date.parse(ins.facts.deadline) - Date.parse(today)) / 86400000',after:'(Date.parse(ins.facts.deadline) - Date.parse(today)) / 86400000 + 1',test:http,pattern:'^deadline civil',failure:'insurance days use civil date difference without inclusive counting'},
 {id:'inspection-deadline',file:records,before:'Date.parse(inspect.facts.deadline)',after:'Date.parse(ins!.facts.deadline)',test:http,pattern:'^deadline civil',failure:'official inspection deadline drives days remaining'},
 {id:'maintenance-mixing',file:'src/service/maintenanceOperations.ts',before:'  return { vehicleId, bills, lifetimeTotal: money(total),',after:"  const policy = await db.queryOne(\"SELECT facts FROM vehicle_deadline_records WHERE vehicle_id = ? AND kind = 'insurance' ORDER BY revision DESC LIMIT 1\", [vehicleId]); if (policy) total += minor(String((policy.facts as { premium: string }).premium));\n  return { vehicleId, bills, lifetimeTotal: money(total),",test:http,pattern:'^deadline retries',failure:'insurance never changes maintenance bills or totals'},
 {id:'table-acl',file:schema,before:'REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;',after:'-- private ACL omitted',test:'test/integration/reminderSchema.ts',pattern:'^reminder tables',failure:'direct clients have no reminder table privileges'},
 {id:'table-rls',file:schema,before:'ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;',after:'-- RLS omitted',test:'test/integration/reminderSchema.ts',pattern:'^reminder tables',failure:'every reminder table enables RLS'},
 {id:'restrictive-policy',file:schema,before:'AS RESTRICTIVE FOR ALL',after:'AS PERMISSIVE FOR ALL',test:'test/integration/reminderSchema.ts',pattern:'^reminder tables',failure:'restrictive policy still denies accidentally granted client reads'},
 {id:'sequence-acl',file:schema,before:'REVOKE ALL ON SEQUENCE vehicle_deadline_records_id_seq FROM PUBLIC, anon, authenticated;',after:'-- sequence ACL omitted',test:'test/integration/reminderSchema.ts',pattern:'^reminder tables',failure:'deadline sequence is private'},
 {id:'immutable-history',file:schema,before:"RAISE EXCEPTION 'Deadline history is immutable';",after:'RETURN NEW;',test:'test/integration/reminderSchema.ts',pattern:'^reminder tables',failure:'deadline originals and prior versions cannot be rewritten'},
 {id:'ipc-session',file:'src/main/ipc/dataHandlers.ts',before:'const accessToken = await sessions.requireSession(event)',after:"const accessToken = /^(deadlines|reminders):/.test(channel) ? 'invalid' : await sessions.requireSession(event)",test:'test/e2e/reminderAuthority.ts',pattern:'^native appointment',failure:'every new IPC operation requires a verified trusted frame session'},
 {id:'failed-save-dismissed',file:'src/renderer/src/components/VehicleDeadlines.tsx',before:'catch (e) { setSaveError(operationErrorMessage(e)) }',after:'catch (e) { setForm(null) }',test:native,pattern:'^native records official',failure:'completion date is required together with the new deadline'},
 {id:'deadline-stale-read',file:'src/renderer/src/components/VehicleDeadlines.tsx',before:'generation.current++; setHistory(saved)',after:'setHistory(saved)',test:races,pattern:'^native late real',failure:'late record read must not replace accepted completion'},
 {id:'issuer-binding',file:authority,before:'principal.issuer !== config.owner.issuer',after:'false',occurrences:2,extra:[{before:'principal?.issuer === config.owner.issuer',after:'true'}],test:http,pattern:'^deadline validation',failure:'missing or mismatched trusted issuer and subject cannot grant authority'},
 {id:'independent-http',file:'src/service/server.ts',before:'const principal = await getVerifiedPrincipal(token, options.auth)',after:"const principal = operation.kind === 'deadlines' && !token ? { ...options.reminders!.owner, email: 'forged@example.com' } : await getVerifiedPrincipal(token, options.auth)",test:http,pattern:'^deadline retries',failure:'independent HTTP verification denies missing and forged sessions'},
 {id:'insurance-currency',file:records,before:"f.currency !== 'SEK'",after:'false',test:http,pattern:'^deadline validation',failure:'invalid policy facts dates and SEK amounts are refused'},
 {id:'premium-rounding',file:records,before:'premium: f.premium',after:'premium: Number(f.premium).toFixed(2)',test:http,pattern:'^deadline retries',failure:'premium precision is preserved without rounding'},
 {id:'expiry-day',file:records,before:'ins.facts.deadline < today',after:'ins.facts.deadline <= today',test:http,pattern:'^deadline civil',failure:'insurance status respects coverage start and expiry day'},
 {id:'authority-stale-read',file:'src/renderer/src/components/ReminderAuthority.tsx',before:'generation.current++; setState(saved)',after:'setState(saved)',test:races,pattern:'^native late real',failure:'late authority read must not replace accepted appointment'}
 ,{id:'composed-no-effect-propagation',file:'src/service/userOperations.ts',before:'if (!mutationStarted && !(error instanceof AccountActionNotApplied))',after:'if (false)',test:'test/integration/reminderComposition.ts',pattern:'^both guards release',failure:'healthy authorized retry follows a no-effect inner denial'}
 ,{id:'composed-provider-start',file:'src/service/userManagement.ts',before:"if (['PUT','DELETE'].includes(method)) config.onMutationStart?.()",after:'// actual submission marker omitted',test:'test/integration/reminderComposition.ts',pattern:'^both guards hold',failure:'both designation sets reject the actual unknown target'}
 ,{id:'composed-kit-boundary',file:'src/service/userOperations.ts',before:'protectKitAccountAction(db, match![1], principal, authority, config, ',after:'((run: () => Promise<T>) => run())(',test:'test/integration/reminderComposition.ts',pattern:'^both guards release',failure:'either protected set denies ordinary takeover'}
 ,{id:'composed-reminder-boundary',file:'src/service/userOperations.ts',before:"withReminderAccountAction(db, reminders, principal, { issuer: new URL('/auth/v1', config.url).href, subject: match![1] }, () => qualifyNoEffect(action), unavailable)",after:'qualifyNoEffect(action)',test:'test/integration/reminderComposition.ts',pattern:'^both guards release',failure:'either protected set denies ordinary takeover'}
 ,{id:'completed-target-version',file:designation,before:'if(actualVersion.changing || actualVersion.version!==targetVersion.version)',after:'if(actualVersion.changing)',test:'test/integration/reminderComposition.ts',pattern:'^reminder appointment rejects',failure:'completed account change invalidates the earlier reminder target lookup'}
 ,{id:'completed-actor-version',file:authority,before:"('accountVersion' in principal && principal.accountVersion!==kit.version)",after:'false',test:'test/integration/reminderComposition.ts',pattern:'^completed Auth action',failure:'completed Auth action rejects stale reminder actor verification'}
 ,{id:'misconfigured-reminder-issuer',file:authority,before:'target.issuer !== principal.issuer',after:'target.issuer !== config.owner.issuer',test:'test/integration/reminderComposition.ts',pattern:'^mismatched reminder owner issuer',failure:'mismatched reminder owner issuer preserves ordinary other-account management'}
 ,{id:'phone-route-composition',file:'src/service/server.ts',before:'        ?? resolvePhoneAssignment(request, options.accounts, options.now, photos)',after:'',test:'test/integration/reminderPhoneComposition.ts',pattern:'^composed phone assignments',failure:'composed phone assignment reaches the same authenticated inventory service'}
]
// Removing both preflight and transactional appointment checks is one permission
// mutation. Keep valid syntax; their deliberate redundancy is not an exclusion.
const designationMutant=plans.find(p=>p.id==='designation-permission')!
designationMutant.before="if (!isReminderOwner(config, principal) || !await canMaintainReminders"
designationMutant.after="if (false && !isReminderOwner(config, principal) || false && !await canMaintainReminders"
designationMutant.occurrences=2

const directory=resolve(process.env.DIGINEXT_REMINDER_REPORT_DIRECTORY??'output/testing/ticket30/qualification')
const phase=process.env.DIGINEXT_REMINDER_PHASE??'all'
assert.ok(['all','baseline','mutate'].includes(phase))
const identity=sourceIdentity(),hash=(v:string|Buffer)=>createHash('sha256').update(v).digest('hex')
if(phase!=='mutate'){mkdirSync(directory);writeFileSync(join(directory,'input-map.json'),JSON.stringify(identity,null,2))}
for(const p of plans){assert.equal(readFileSync(p.file,'utf8').split(p.before).length-1,p.occurrences??1,`unique mutation anchor ${p.id}`);for(const e of p.extra??[])assert.equal(readFileSync(p.file,'utf8').split(e.before).length,2,`unique extra anchor ${p.id}`)}
if(process.env.DIGINEXT_REMINDER_VALIDATE_ONLY==='true'){console.log(`Validated ${plans.length} distinct scoped mutation plans; no heavy child executed.`);process.exit(0)}
const frozen=mkdtempSync(join(tmpdir(),'diginext30-qualification-')),workspace=join(frozen,'source')
const environment={DIGINEXT_TEST_CONFIG:'/home/shehanp12/Projects/test/diginext/.env.test.local',DIGINEXT_TEST_FIXTURE_DIRECTORY:join(directory,'fixtures'),TZ:'Europe/Stockholm',PATH:'/home/shehanp12/.cache/diginext-test-tools/usr/bin:'+process.env.PATH}
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY,{recursive:true})
const run=(name:string,files:string[],pattern?:string)=>runHeavyChild({cwd:workspace,directory,name,environment,timeout:600000,args:['-e',`const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`,JSON.stringify(['--import','tsx','--test','--test-concurrency=1',...(pattern?[`--test-name-pattern=${pattern}`]:[]),...files])]})
try{
 copyMutationWorkspace(workspace,identity.inputs)
 if(phase!=='mutate'){
  const report={identity:identity.inputTreeSha256,scope:'Actual checked21/25 ordered1–13 composition, reminder records and affected account, original, context, upgrade and native boundaries',groups:[] as unknown[],complete:false}
  for(const group of [
   {name:'records-authority-http',count:7,files:[http,permissions,'test/integration/reminderLifecycle.ts']},
   {name:'composed-effects-runtime-preservation',count:10,files:['test/integration/reminderComposition.ts','test/integration/reminderRuntime.ts','test/integration/reminderPreservation.ts','test/integration/reminderPhoneComposition.ts']},
   {name:'schema',count:2,files:['test/integration/reminderSchema.ts']},
   {name:'affected-kit-accounts',count:8,files:['test/integration/valuableAccounts.ts','test/integration/valuableAccountOutcome.ts']},
   {name:'affected-upgrades',count:5,files:['test/integration/postgresUpgrades.ts','test/integration/valuableUpgrade.ts']},
   {name:'native',count:8,files:[native,'test/e2e/reminderAuthority.ts',races,'test/e2e/valuableJourney.ts','test/e2e/billContextProjectRefresh.ts','test/e2e/postgresUpgrades.ts']},
   {name:'vehicle-register',count:1,files:['test/e2e/vehicles.ts'],pattern:'^native Vehicles register'},
   {name:'phone-http',count:3,files:['test/integration/phoneAssignment.ts']},
   {name:'phone-browser',count:2,files:['test/e2e/phone.ts'],pattern:'^phone website signs|^camera phone saves'}
  ]){
   assert.deepEqual(sourceIdentity().inputs,identity.inputs)
   const child=run(group.name,group.files,group.pattern)
   report.groups.push({...group,status:child.result.status,lease:child.lease,logSha256:hash(child.output)});writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
   assert.equal(child.result.status,0,`baseline ${group.name} must pass`);assert.match(child.output,new RegExp(`tests ${group.count}\\b`));assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output),false)
   console.log(`GREEN ${group.name}: ${group.count}`)
  }
  report.complete=true;writeFileSync(join(directory,'baseline.json'),JSON.stringify(report,null,2))
 }
 if(phase!=='baseline'){
  const baseline=JSON.parse(readFileSync(join(directory,'baseline.json'),'utf8'));assert.equal(baseline.complete,true);assert.equal(baseline.identity,identity.inputTreeSha256)
  const report={identity:identity.inputTreeSha256,scope:'Ticket30 hand-seeded critical rules on the actual checked21 composition;38 retained record/capability rules and8 concrete composition rules',exclusions:['No runtime worker/mail provider/recipient mechanism is implemented or mutated. Actual kit authority and ordered1–13 are exercised; mutation score applies only to these46 named public-operation rules. Windows/macOS installers and production are not qualified.'],mutations:[] as unknown[],complete:false}
  for(const plan of plans){
   assert.deepEqual(sourceIdentity().inputs,identity.inputs)
   const path=join(workspace,plan.file),original=readFileSync(path,'utf8');let transformed=original.replaceAll(plan.before,plan.after);for(const e of plan.extra??[])transformed=transformed.replaceAll(e.before,e.after);writeFileSync(path,transformed)
   try{
    const child=run(plan.id,[plan.test],plan.pattern),executed=/tests 1\b/.test(child.output)&&!/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome=child.result.status===124?'timed-out':child.result.signal||/deadlock detected|Owned .*cleanup failed|Owned Auth fixture creation failed|TimeoutError:.*(?:click|selectOption|fill)/is.test(child.output)?'invalid':executed?classifyMutation(child.result,plan.failure):'uncovered'
    report.mutations.push({...plan,outcome,executed,originalSha256:hash(original),transformedSha256:hash(readFileSync(path)),logSha256:hash(child.output),lease:child.lease})
    writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2));console.log(`${outcome}: ${plan.id}`)
   }finally{writeFileSync(path,original)}
  }
  report.complete=true;writeFileSync(join(directory,'mutations.json'),JSON.stringify(report,null,2))
  assert.equal(report.mutations.every(m=>Reflect.get(m as object,'outcome')==='killed'),true,'every non-equivalent critical mutant requires its intended assertion kill')
 }
 assert.deepEqual(sourceIdentity().inputs,identity.inputs)
}finally{rmSync(frozen,{recursive:true,force:true})}
