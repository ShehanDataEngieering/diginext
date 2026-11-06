import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

const http = 'test/integration/maintenance.ts', native = 'test/e2e/maintenance.ts'
const operation = 'src/service/maintenanceOperations.ts', migration = 'src/main/db/migrations/maintenance.ts'
type Mutant = { id: string; file: string; before: string; after: string; test: string; pattern: string; failure: string }
const plans: Mutant[] = [
 { id: 'vat-subtraction', file: operation, before: 'total += minor(bill.invoiceTotal)', after: 'total += minor(bill.invoiceTotal) * 80n / 100n', test: http, pattern: '^maintenance create retries', failure: 'VAT inclusive invoice must not be reduced or duplicated' },
 { id: 'omitted-bill', file: operation, before: 'for (const bill of bills)', after: 'for (const bill of bills.slice(0, 1))', test: http, pattern: '^maintenance create retries', failure: 'both VAT inclusive bills must count exactly once' },
 { id: 'double-count-context', file: operation, before: 'total += minor(bill.invoiceTotal)', after: 'total += minor(bill.invoiceTotal) * 2n', test: http, pattern: '^maintenance bills stay', failure: 'project stays and audit context cannot duplicate monetary counting' },
 { id: 'entry-year', file: operation, before: 'bill.maintenanceDate.slice(0, 4)', after: 'bill.entryTime.slice(0, 4)', test: http, pattern: '^maintenance create retries', failure: 'bill date determines the year rather than entry time' },
 { id: 'imprecise-sum', file: operation, before: "BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))", after: 'BigInt(Math.round(Number(amount) * 100))', test: http, pattern: '^maintenance exact decimal', failure: 'precise totals must not lose a cent beyond safe integer range' },
 { id: 'currency-validation', file: operation, before: "input.currency !== 'SEK'", after: 'false', test: http, pattern: '^maintenance exact decimal', failure: 'invalid currency date or amount must be refused without rounding' },
 { id: 'date-validation', file: operation, before: 'new Date(input.maintenanceDate).toISOString().slice(0, 10) !== input.maintenanceDate', after: 'false', test: http, pattern: '^maintenance exact decimal', failure: 'invalid currency date or amount must be refused without rounding' },
 { id: 'amount-rounding', file: operation, before: '\\d{1,2}', after: '\\d{1,3}', test: http, pattern: '^maintenance exact decimal', failure: 'invalid currency date or amount must be refused without rounding' },
 { id: 'create-receipt-disabled', file: operation, before: 'if (prior) {\n      if (!isDeepStrictEqual(prior.request_payload, input))', after: 'if (prior && false) {\n      if (!isDeepStrictEqual(prior.request_payload, input))', test: http, pattern: '^maintenance create retries', failure: 'concurrent bill retries must return one logical save' },
 { id: 'receipt-facts-unchecked', file: operation, before: '!isDeepStrictEqual(prior.request_payload, input)', after: 'false', test: http, pattern: '^maintenance create retries', failure: 'request identity reuse must reject changed invoice facts' },
 { id: 'edit-receipt-disabled', file: operation, before: 'if (prior) {\n        if (!isDeepStrictEqual(prior.request_payload, change))', after: 'if (prior && false) {\n        if (!isDeepStrictEqual(prior.request_payload, change))', test: http, pattern: '^maintenance edits require', failure: 'concurrent edit replay must append only one audit version' },
 { id: 'reason-optional', file: operation, before: '!edit.reason.trim()', after: "!(edit.reason = edit.reason.trim() || 'No reason')", test: http, pattern: '^maintenance edits require', failure: 'edit requires a nonblank correction reason' },
 { id: 'stale-edit', file: operation, before: 'current.revision !== change.expectedRevision', after: 'false', test: http, pattern: '^maintenance edits require', failure: 'stale concurrent edits must not overwrite an accepted version' },
 { id: 'original-replaced', file: operation, before: 'original,\n      revision:', after: 'original: changes.at(-1) ?? original,\n      revision:', test: http, pattern: '^maintenance edits require', failure: 'original complete invoice facts actor and time must remain unchanged' },
 { id: 'prior-edit-lost', file: operation, before: 'revision: changes.length, edits: changes', after: 'revision: changes.length, edits: changes.slice(-1)', test: http, pattern: '^maintenance edits require', failure: 'prior complete invoice facts must survive subsequent edits' },
 { id: 'wrong-vehicle-read', file: operation, before: 'FROM maintenance_bills WHERE vehicle_id = ? ORDER BY id', after: 'FROM maintenance_bills WHERE vehicle_id = ? OR true ORDER BY id', test: http, pattern: '^maintenance edits require', failure: 'other vehicle must not expose this bill' },
 { id: 'unverified-entry-actor', file: operation, before: 'input.invoiceTotal, actor]', after: "input.invoiceTotal, 'forged@example.com']", test: http, pattern: '^maintenance edits require', failure: 'bill actor must come from independently verified identity' },
 { id: 'independent-auth-removed', file: 'src/service/server.ts', before: 'const entryActor = await getVerifiedEmail(token, options.auth)', after: "const entryActor = operation.kind.startsWith('maintenance.') ? 'forged@example.com' : await getVerifiedEmail(token, options.auth)", test: http, pattern: '^maintenance HTTP independently', failure: 'every maintenance operation must require independently verified HTTP identity' },
 { id: 'ipc-auth-removed', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = channel.startsWith('maintenance:') ? 'invalid' : await sessions.requireSession(event)", test: native, pattern: '^native maintenance denies', failure: 'all maintenance IPC operations must require trusted live session' },
 { id: 'rls-omitted', file: migration, before: 'ALTER TABLE maintenance_bills ENABLE ROW LEVEL SECURITY;', after: '-- RLS omitted', test: http, pattern: '^migration9 protects', failure: 'new maintenance tables require deliberate RLS' },
 { id: 'table-acl-omitted', file: migration, before: 'REVOKE ALL ON maintenance_bills FROM PUBLIC, anon, authenticated;', after: '-- ACL omitted', test: http, pattern: '^migration9 protects', failure: 'direct client ACL must deny maintenance tables' },
 { id: 'sequence-acl-omitted', file: migration, before: 'REVOKE ALL ON SEQUENCE maintenance_bills_id_seq FROM PUBLIC, anon, authenticated;', after: '-- sequence ACL omitted', test: http, pattern: '^migration9 protects', failure: 'direct client ACL must deny maintenance sequences' },
 { id: 'restrictive-policy', file: migration, before: 'ON maintenance_bills AS RESTRICTIVE FOR ALL', after: 'ON maintenance_bills AS PERMISSIVE FOR ALL', test: http, pattern: '^migration9 protects', failure: 'restrictive maintenance policy must deny accidental permissive reads' },
 { id: 'immutable-history', file: migration, before: "RAISE EXCEPTION 'Maintenance history is immutable';", after: 'RETURN NEW;', test: http, pattern: '^migration9 protects', failure: 'original invoice must reject silent rewrite' },
 { id: 'stale-read-overwrite', file: 'src/renderer/src/components/Maintenance.tsx', before: 'generation.current += 1', after: '// generation invalidation omitted', test: native, pattern: '^native maintenance late', failure: 'late empty history must not overwrite accepted save' },
 { id: 'create-failure-dismissed', file: 'src/renderer/src/components/Maintenance.tsx', before: 'catch (e) { setSaveError(operationErrorMessage(e)) }', after: 'catch (e) { setForm(null) }', test: native, pattern: '^native maintenance failed create', failure: 'failed bill create must show an actionable error' },
 { id: 'edit-failure-dismissed', file: 'src/renderer/src/components/Maintenance.tsx', before: 'catch (e) { setSaveError(operationErrorMessage(e)) }', after: 'catch (e) { setForm(null) }', test: native, pattern: '^native maintenance edits', failure: 'missing correction reason must refuse the edit' }
]
const directory = resolve(process.env.DIGINEXT_MAINTENANCE_REPORT_DIRECTORY ?? 'output/testing/ticket17/qualification')
const phase = process.env.DIGINEXT_MAINTENANCE_PHASE ?? 'all'
assert.ok(['all', 'baseline', 'mutate'].includes(phase))
const identity = sourceIdentity(), hash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex')
if (phase !== 'mutate') { mkdirSync(directory); writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)) }
for (const p of plans) assert.equal(readFileSync(p.file, 'utf8').split(p.before).length, 2, `unique mutation anchor ${p.id}`)
const frozen = mkdtempSync(join(tmpdir(), 'diginext17-qualification-')), workspace = join(frozen, 'source')
const environment = { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm', PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH }
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
const run = (name: string, files: string[], pattern?: string) => runHeavyChild({ cwd: workspace, directory, name, environment, timeout: 480000,
 args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`, JSON.stringify(['--import','tsx','--test','--test-concurrency=1',...(pattern ? [`--test-name-pattern=${pattern}`] : []),...files])] })
try {
 copyMutationWorkspace(workspace, identity.inputs)
 const baselinePath = join(directory, 'baseline.json')
 if (phase !== 'mutate') {
  const groups = [
   { name: 'maintenance-http', count: 6, files: [http] }, { name: 'maintenance-native', count: 5, files: [native] },
   { name: 'affected-register', count: 11, files: ['test/integration/vehicleService.ts','test/e2e/vehicles.ts'] },
   { name: 'affected-stays', count: 12, files: ['test/integration/vehicleStays.ts','test/e2e/vehicleStays.ts'] },
   { name: 'upgrades', count: 5, files: ['test/integration/postgresUpgrades.ts','test/e2e/postgresUpgrades.ts'] }
  ]
  const report = { identity: identity.inputTreeSha256, groups: [] as unknown[], complete: false }
  for (const group of groups) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   const child = run(group.name, group.files)
   report.groups.push({ ...group, status: child.result.status, lease: child.lease, logSha256: hash(child.output) }); writeFileSync(baselinePath, JSON.stringify(report, null, 2))
   assert.equal(child.result.status, 0, `baseline ${group.name} must pass`); assert.match(child.output, new RegExp(`tests ${group.count}\\b`)); assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false)
   console.log(`GREEN ${group.name}: ${group.count}`)
  }
  report.complete = true; writeFileSync(baselinePath, JSON.stringify(report, null, 2))
 }
 if (phase !== 'baseline') {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')); assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256)
  const report = { identity: identity.inputTreeSha256, scope: 'Ticket17 hand-seeded critical rules only', exclusions: ['Insurance premiums have no delivered table/input/query in Ticket17; no synthetic expense category or future policy implementation. Context selection/reselection and attachments belong to Tickets19/18; monetary duplication is mutated directly and repeated stays are exercised.'], mutations: [] as unknown[], complete: false }
  for (const plan of plans) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   const path = join(workspace, plan.file), original = readFileSync(path, 'utf8'); writeFileSync(path, original.replace(plan.before, plan.after))
   try {
    const child = run(plan.id, [plan.test], plan.pattern), executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome = child.result.status === 124 ? 'timed-out' : /deadlock detected|Owned .*cleanup failed|Owned Auth fixture creation failed/i.test(child.output) ? 'invalid' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
    report.mutations.push({ ...plan, outcome, executed, originalSha256: hash(original), transformedSha256: hash(readFileSync(path)), logSha256: hash(child.output), lease: child.lease })
    writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); console.log(`${outcome}: ${plan.id}`)
   } finally { writeFileSync(path, original) }
  }
  report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
  assert.equal(report.mutations.every(m => Reflect.get(m as object, 'outcome') === 'killed'), true, 'every non-equivalent critical mutant requires intended assertion kill')
 }
 assert.deepEqual(sourceIdentity().inputs, identity.inputs)
} finally { rmSync(frozen, { recursive: true, force: true }) }
