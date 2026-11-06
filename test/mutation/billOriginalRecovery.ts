import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

const recovery = 'test/integration/billOriginalRecovery.ts'
const original = 'test/integration/billOriginals.ts'
const operation = 'src/service/billOriginalOperations.ts'
const storage = 'src/service/privateObjects.ts'
const plans = [
  { id: 'settlement-authorizes-cleanup', file: operation, before: 'if (completionKnown) {', after: 'if (true) {', test: recovery, pattern: '^original recovery', failure: 'late acknowledged-loss original must retain its exact unconfirmed recovery intent' },
  { id: 'uncertain-error-treated-definitive', file: storage, before: "const rejected = result.error.name === 'StorageApiError' && (\n          [401, 403].includes(result.error.status ?? 0) ||\n          (result.error.status === 400 && result.error.statusCode === '403' && 'code' in result.error && result.error.code === 'AccessDenied')\n        )", after: 'const rejected = true', test: recovery, pattern: '^original recovery', failure: 'late acknowledged-loss original must retain its exact unconfirmed recovery intent' },
  { id: 'age-authorizes-unknown-cleanup', file: operation, before: 'intent.ready_at === null', after: 'false', test: recovery, pattern: '^original recovery', failure: 'uncertain late-write intent must survive bounded retry cleanup' },
  { id: 'confirmed-upload-not-known', file: operation, before: 'try { await store.upload(reference, bytes, BILL_ORIGINAL_MIME[extension]); completionKnown = true }', after: 'try { await store.upload(reference, bytes, BILL_ORIGINAL_MIME[extension]); completionKnown = false }', test: original, pattern: '^original HTTP real provider', failure: 'confirmed owned cleanup must clear exact intents' },
  { id: 'provider-upload-error-ignored', file: storage, before: 'if (result.error) {', after: 'if (false) {', test: original, pattern: '^original HTTP real provider', failure: 'provider upload rejection cannot report saved original' }
]
const directory = resolve(process.env.DIGINEXT_RECOVERY_REPORT_DIRECTORY ?? 'output/testing/ticket18-recovery/qualification')
const phase = process.env.DIGINEXT_RECOVERY_PHASE ?? 'all'
assert.ok(['all', 'baseline', 'mutate'].includes(phase))
const identity = sourceIdentity(), hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')
for (const plan of plans) assert.equal(readFileSync(plan.file, 'utf8').split(plan.before).length, 2, `unique mutation anchor ${plan.id}`)
if (phase !== 'mutate') { mkdirSync(directory); writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)) }
const frozen = mkdtempSync(join(tmpdir(), 'diginext18-recovery-')), workspace = join(frozen, 'source')
const environment = {
  DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local',
  DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm',
  PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH
}
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
function run(name: string, files: string[], pattern?: string) {
  const caseDirectory = join(directory, name + '-case'); mkdirSync(caseDirectory, { recursive: true })
  return runHeavyChild({ cwd: workspace, directory, name, environment: { ...environment, DIGINEXT_RECOVERY_CASE_DIRECTORY: caseDirectory }, timeout: 600000,
    args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`,
      JSON.stringify(['--import', 'tsx', '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...files])] })
}
try {
  copyMutationWorkspace(workspace, identity.inputs)
  if (phase !== 'mutate') {
    const report = { identity: identity.inputTreeSha256, groups: [] as unknown[], complete: false }
    for (const group of [
      { name: 'original-http-and-recovery', count: 7, files: [original, recovery] },
      { name: 'original-native', count: 4, files: ['test/e2e/billOriginals.ts'] },
      { name: 'shared-photo-boundary', count: 9, files: ['test/integration/photoService.ts'] }
    ]) {
      assert.deepEqual(sourceIdentity().inputs, identity.inputs)
      const child = run(group.name, group.files)
      report.groups.push({ ...group, status: child.result.status, logSha256: hash(child.output), lease: child.lease })
      writeFileSync(join(directory, 'baseline.json'), JSON.stringify(report, null, 2))
      assert.equal(child.result.status, 0, `baseline ${group.name}`)
      assert.match(child.output, new RegExp(`tests ${group.count}\\b`))
      assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false)
      console.log(`GREEN ${group.name}: ${group.count}`)
    }
    report.complete = true; writeFileSync(join(directory, 'baseline.json'), JSON.stringify(report, null, 2))
  }
  if (phase !== 'baseline') {
    const baseline = JSON.parse(readFileSync(join(directory, 'baseline.json'), 'utf8'))
    assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256)
    const report = { identity: identity.inputTreeSha256, scope: 'Ticket18 lost upload acknowledgement / late real provider write and affected confirmed cleanup only; original35/23 remains immutable historical evidence', mutations: [] as unknown[], complete: false }
    for (const plan of plans) {
      assert.deepEqual(sourceIdentity().inputs, identity.inputs)
      const filename = join(workspace, plan.file), before = readFileSync(filename, 'utf8')
      writeFileSync(filename, before.replace(plan.before, plan.after))
      try {
        const child = run(plan.id, [plan.test], plan.pattern)
        const executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
        const outcome = child.result.status === 124 ? 'timed-out' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
        report.mutations.push({ ...plan, outcome, executed, originalSha256: hash(before), transformedSha256: hash(readFileSync(filename)), logSha256: hash(child.output), lease: child.lease })
        writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
        console.log(`${outcome}: ${plan.id}`)
      } finally { writeFileSync(filename, before) }
    }
    report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
    assert.ok(report.mutations.every(row => Reflect.get(row as object, 'outcome') === 'killed'), 'every scoped recovery mutant requires its intended assertion kill')
  }
  assert.deepEqual(sourceIdentity().inputs, identity.inputs)
} finally { rmSync(frozen, { recursive: true, force: true }) }
