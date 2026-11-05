import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { sourceIdentity } from '../support/sourceIdentity'
import { classifyMutation } from '../support/mutationResult'
import { runHeavyChild } from '../support/heavyLease'

const directory = resolve(process.env.DIGINEXT_PUBLIC_REPORT_DIRECTORY ?? 'output/testing/ticket09/mutations')
mkdirSync(directory, { recursive: false })
const identity = sourceIdentity()
writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)+'\n')
const hash=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
const plan = [
 { id:'package-private-file',file:'electron-builder.yml',before:'win:\n',after:'extraResources:\n  - from: .env.production.local\n    to: .env\nwin:\n',test:'test/e2e/publicPackage.ts',pattern:'Linux unpacked package',failure:'release must contain no environment file' },
 { id:'build-private-values',file:'src/main/config/environment.ts',before:'return { SUPABASE_URL: url,',after:'return { ...values, SUPABASE_URL: url,',test:'test/e2e/publicPackage.ts',pattern:'Linux unpacked package',failure:'release resource contains privileged material' },
 { id:'startup-private-requirement',file:'src/main/config/environment.ts',before:'const selected = publicDesktopConfiguration(values, options.mode)',after:"const selected = publicDesktopConfiguration(values, options.mode); if (!environment.POSTGRES_CONNECTION_STRING) throw new Error('Database required')",test:'test/integration/publicConfiguration.ts',pattern:'packaged runtime uses only',failure:'public runtime must not require private configuration' },
 { id:'public-service-key',file:'src/main/config/environment.ts',before:"if (!key.trim() || key.startsWith('sb_secret_') || role === 'service_role')",after:'if (false)',test:'test/integration/publicConfiguration.ts',pattern:'packaged runtime uses only',failure:'privileged keys must be refused' },
 { id:'table-grants',file:'src/main/db/migrations/privateInventoryPolicy.ts',before:'REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;',after:'-- Removed explicit table revocation',test:'test/integration/publicAccess.ts',pattern:'upgrade removes inherited',failure:'anon direct read must be denied after upgrade' },
 { id:'sequence-grants',file:'src/main/db/migrations/privateInventoryPolicy.ts',before:'REVOKE ALL ON SEQUENCE ${name} FROM PUBLIC, anon, authenticated',after:'SELECT 1',test:'test/integration/publicAccess.ts',pattern:'upgrade removes inherited',failure:'anon direct sequence access must be denied after upgrade' },
 { id:'row-security',file:'src/main/db/migrations/privateInventoryPolicy.ts',before:'ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;',after:'-- Removed row security',test:'test/integration/publicAccess.ts',pattern:'upgrade removes inherited',failure:'anon RLS must hide the existing row' },
 { id:'restrictive-client-policy',file:'src/main/db/migrations/privateInventoryPolicy.ts',before:'AS RESTRICTIVE FOR ALL',after:'AS PERMISSIVE FOR ALL',test:'test/integration/publicAccess.ts',pattern:'upgrade removes inherited',failure:'anon RLS must hide the existing row' }
]
const report = { scope:'Ticket09 public resource inclusion, public-key selection and inventory client access policy only', identity:identity.inputTreeSha256, baselines:[] as unknown[], mutations:[] as unknown[], complete:false }
const save=()=>writeFileSync(join(directory,'report.json'),JSON.stringify(report,null,2)+'\n')
const frozen=mkdtempSync(join(tmpdir(),'diginext09-frozen-'))
try {
 const workspace=join(frozen,'source'); copyMutationWorkspace(workspace,identity.inputs)
 const baseline=runHeavyChild({cwd:workspace,directory,name:'baseline',args:['--import','tsx','--test','--test-concurrency=1',
  'test/e2e/publicDesktop.ts','test/e2e/publicPackage.ts','test/integration/publicAccess.ts','test/integration/publicConfiguration.ts',
  'test/integration/environmentSelection.ts','test/integration/serviceStartup.ts'],timeout:600_000,environment:{DIGINEXT_PUBLIC_PACKAGE_ARTIFACT_DIRECTORY:join(directory,'accepted-package')}})
 report.baselines.push({name:'public',count:17,status:baseline.result.status,logSha256:hash(baseline.output),lease:baseline.lease});save()
 assert.equal(baseline.result.status,0,'unmodified Ticket09 baseline must pass before mutants')
 assert.ok(baseline.output.includes('tests 17'),'public baseline must run 17 declared cases')
 assert.equal(/(?:skipped|cancelled) [1-9]/.test(baseline.output),false,'baseline must have no skips/cancellations')
 const regressionGroups = [
  {name:'upgrades',count:5,pattern:'.*',files:['test/integration/postgresUpgrades.ts','test/e2e/postgresUpgrades.ts']},
  {name:'accounts',count:2,pattern:'account service capability owns|native Settings account lifecycle',files:['test/integration/accountVehicleComposition.ts','test/e2e/userService.ts']},
  {name:'vehicle-account-policy',count:1,pattern:'native account transfer retains',files:['test/e2e/vehicleStays.ts']},
  {name:'workbook-policy',count:3,pattern:'native workbook Browse import|native imported inventory closes out|native project export preserves',files:['test/e2e/workbookService.ts']}
 ]
 for(const group of regressionGroups) {
  const child=runHeavyChild({cwd:workspace,directory,name:group.name,args:['--import','tsx','--test','--test-concurrency=1',`--test-name-pattern=${group.pattern}`,...group.files],timeout:600_000})
  report.baselines.push({name:group.name,status:child.result.status,count:group.count,logSha256:hash(child.output),lease:child.lease});save()
  assert.equal(child.result.status,0,`affected ${group.name} baseline must pass`)
  assert.ok(child.output.includes(`tests ${group.count}`),`affected ${group.name} must run its exact declared count`)
  assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output),false,'affected baseline must have no skips/cancellations')
 }
 console.log('BASELINE GREEN: 28 declared combined cases; starting eight scoped mutants')
 for(const mutation of plan) {
  assert.deepEqual(sourceIdentity().inputs,identity.inputs,'source inputs must remain frozen during mutation checks')
  const source=readFileSync(join(workspace,mutation.file),'utf8')
  assert.equal(source.split(mutation.before).length,2,`unique mutation anchor: ${mutation.id}`)
  const changed=source.replace(mutation.before,mutation.after)
  writeFileSync(join(workspace,mutation.file),changed)
  try {
   const child=runHeavyChild({cwd:workspace,directory,name:mutation.id,args:['--import','tsx','--test',`--test-name-pattern=${mutation.pattern}`,mutation.test],timeout:300_000})
   const outcome=child.result.status===124?'timed-out':classifyMutation(child.result,mutation.failure)
   report.mutations.push({...mutation,outcome,originalSha256:hash(source),mutatedSha256:hash(changed),logSha256:hash(child.output),lease:child.lease})
   save(); console.log(`${outcome}: ${mutation.id}`)
  } finally {writeFileSync(join(workspace,mutation.file),source)}
 }
 report.complete=true;save()
 assert.equal(report.mutations.every((m)=>Reflect.get(m as object,'outcome')==='killed'),true,'all scoped critical mutants need intended kills')
} finally {rmSync(frozen,{recursive:true,force:true});save()}
