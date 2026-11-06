import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'
import { migrations } from '../../src/main/db/migrations'

const http = 'test/integration/billContext.ts', invalidation = 'test/integration/billContextInvalidation.ts', native = 'test/e2e/billContext.ts', privacy = 'test/integration/billContextMigration.ts'
const operation = 'src/service/billContextOperations.ts', migration = 'src/main/db/migrations/billContext.ts'
type Mutant = { id: string; file: string; before: string; after: string; test: string; pattern: string; failure: string }
const plans: Mutant[] = [
  { id: 'current-project-ownership', file: operation, before: 'stay.arrival.eventDate !== null && stay.arrival.eventDate <= bill.maintenanceDate', after: 'stay.projectId === vehicle.currentProjectId && stay.arrival.eventDate !== null && stay.arrival.eventDate <= bill.maintenanceDate', test: http, pattern: '^bill context uses genuine', failure: 'context dates must respect unknown start shared boundaries and genuine gaps' },
  { id: 'arrival-boundary', file: operation, before: 'stay.arrival.eventDate <= bill.maintenanceDate', after: 'stay.arrival.eventDate < bill.maintenanceDate', test: http, pattern: '^bill context uses genuine', failure: 'context dates must respect unknown start shared boundaries and genuine gaps' },
  { id: 'departure-boundary', file: operation, before: 'bill.maintenanceDate <= (stay.departure?.eventDate ?? vehicle.today))\n    const unknown', after: 'bill.maintenanceDate < (stay.departure?.eventDate ?? vehicle.today))\n    const unknown', test: http, pattern: '^bill context uses genuine', failure: 'context dates must respect unknown start shared boundaries and genuine gaps' },
  { id: 'unknown-start-invented', file: operation, before: 'const matched = candidates.length === 1 && !unknown', after: 'const matched = candidates.length === 1', test: http, pattern: '^bill context uses genuine', failure: 'context dates must respect unknown start shared boundaries and genuine gaps' },
  { id: 'ambiguous-first-autochoice', file: operation, before: 'const matched = candidates.length === 1 && !unknown', after: 'const matched = candidates.length > 0 && !unknown', test: http, pattern: '^bill context ambiguous', failure: 'same-day boundary must never silently choose a stay' },
  { id: 'original-invoice-date', file: operation, before: 'stay.arrival.eventDate <= bill.maintenanceDate && bill.maintenanceDate <=', after: 'stay.arrival.eventDate <= bill.original.maintenanceDate && bill.original.maintenanceDate <=', test: http, pattern: '^bill context uses genuine', failure: 'unselected date context must derive from effective invoice facts' },
  { id: 'repeat-visits-merged', file: operation, before: 'const stays = vehicle.stays.map(stay => {', after: 'const stays = vehicle.stays.filter((stay, index, all) => all.findIndex(s => s.projectId === stay.projectId) === index).map(stay => {', test: http, pattern: '^bill context uses genuine', failure: 'genuine unknown and zero-day stays must remain separate' },
  { id: 'project-total-omitted-visit', file: operation, before: 'stays.filter(stay => stay.projectId === project.projectId).flatMap', after: 'stays.filter(stay => stay.projectId === project.projectId).slice(0, 1).flatMap', test: http, pattern: '^bill context uses genuine', failure: 'combined project total must sum all separate matching visits exactly' },
  { id: 'context-vat-subtracted', file: operation, before: 'return `${cents / 100n}.${String(cents % 100n)', after: 'const reduced = cents * 80n / 100n\n  return `${reduced / 100n}.${String(reduced % 100n)', test: http, pattern: '^bill context uses genuine', failure: 'stay totals must include departure date once and keep repeat visits separate' },
  { id: 'context-precision-lost', file: operation, before: 'BigInt(whole) * 100n + BigInt(fraction)', after: 'BigInt(Math.round(Number(bill.invoiceTotal) * 100))', test: http, pattern: '^bill context uses genuine', failure: 'project context sums must preserve cents beyond safe integer range' },
  { id: 'original-vehicle-ownership-lost', file: 'src/service/maintenanceOperations.ts', before: 'FROM maintenance_bills WHERE vehicle_id = ? ORDER BY id', after: 'FROM maintenance_bills WHERE vehicle_id = ? OR true ORDER BY id', test: http, pattern: '^bill context ambiguous', failure: 'another vehicle must not expose original bill through context' },
  { id: 'nonmatching-real-stay', file: operation, before: 'const stay = bill.candidates.find(stay => stay.arrival.id === input.stayId)', after: 'const stay = current.stays.find(stay => stay.arrival.id === input.stayId)', test: http, pattern: '^bill context uses genuine', failure: 'unknown or date-unmatched genuine stays cannot be selected' },
  { id: 'selection-reason-optional', file: operation, before: '!body.reason.trim()', after: "!(body.reason = body.reason.trim() || 'No reason')", test: http, pattern: '^bill context ambiguous', failure: 'selection reason cannot be empty' },
  { id: 'stale-context-selection', file: operation, before: 'input.expectedContextRevision !== bill.revision', after: 'false', test: http, pattern: '^bill context ambiguous', failure: 'stale context invoice or movement revision must refuse selection' },
  { id: 'stale-invoice-selection', file: operation, before: 'input.expectedBillRevision !== bill.bill.revision', after: 'false', test: http, pattern: '^bill context ambiguous', failure: 'stale context invoice or movement revision must refuse selection' },
  { id: 'stale-movement-selection', file: operation, before: 'input.expectedMovementRevision !== current.movementRevision', after: 'false', test: http, pattern: '^bill context ambiguous', failure: 'stale context invoice or movement revision must refuse selection' },
  { id: 'selection-request-reuse', file: operation, before: '!isDeepStrictEqual(prior.request_payload, input)', after: 'false', test: http, pattern: '^bill context ambiguous', failure: 'selection request reuse with changed details must conflict' },
  { id: 'forged-selection-actor', file: operation, before: 'input.reason, actor, input.requestId', after: "input.reason, 'forged@example.com', input.requestId", test: http, pattern: '^bill context ambiguous', failure: 'context audit actor must be independently verified' },
  { id: 'prior-selections-lost', file: operation, before: 'bill, candidates, events, revision: events.length', after: 'bill, candidates, events: events.slice(-1), revision: events.length', test: http, pattern: '^bill context ambiguous', failure: 'concurrent retries must append exactly one context version' },
  { id: 'silent-reallocation-after-correction', file: operation, before: "const valid = selected?.status === 'SELECTED' && candidates.some", after: 'const valid = selected !== undefined && candidates.some', test: invalidation, pattern: '^selected context invalidation', failure: 'restored matching dates must not silently reselect an invalidated context' },
  { id: 'invalidation-audit-omitted', file: operation, before: "if (prior?.status !== 'SELECTED' || context.status !== 'UNRESOLVED') continue", after: 'if (true) continue', test: invalidation, pattern: '^selected context invalidation', failure: 'movement invalidation must append an audited unresolved event in the same operation' },
  { id: 'void-invalidation-omitted', file: 'src/service/vehicleStayOperations.ts', before: "await invalidateBillContexts(tx, id, actor, `Movement ${replacement === null ? 'void' : 'correction'}: ${input.reason}`, now)", after: "if (replacement !== null) await invalidateBillContexts(tx, id, actor, `Movement correction: ${input.reason}`, now)", test: invalidation, pattern: '^selected context invalidation', failure: 'failed context invalidation must refuse the triggering void' },
  { id: 'bill-date-invalidation-omitted', file: 'src/service/maintenanceOperations.ts', before: 'await invalidateBillContexts(tx, id, actor, `Bill date correction: ${change.reason}`, now)', after: '// omitted bill date invalidation', test: invalidation, pattern: '^bill date edits', failure: 'failed date invalidation must fail invoice edit' },
  { id: 'vehicle-invoice-double-count', file: 'src/service/maintenanceOperations.ts', before: 'total += minor(bill.invoiceTotal)', after: 'total += minor(bill.invoiceTotal) * 2n', test: http, pattern: '^bill context ambiguous', failure: 'context changes and audit history must count invoice once' },
  { id: 'http-independent-auth-omitted', file: 'src/service/server.ts', before: 'const entryActor = await getVerifiedEmail(token, options.auth)', after: "const entryActor = operation.kind.startsWith('billContext.') ? 'forged@example.com' : await getVerifiedEmail(token, options.auth)", test: http, pattern: '^bill context HTTP', failure: 'context history needs independently verified HTTP authority' },
  { id: 'ipc-auth-omitted', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = channel.startsWith('bill-context:') ? 'invalid' : await sessions.requireSession(event)", test: native, pattern: '^native historical', failure: 'rejected desktop context operations must stop before HTTP' },
  { id: 'context-rls-omitted', file: migration, before: 'ALTER TABLE maintenance_bill_context_events ENABLE ROW LEVEL SECURITY;', after: '-- RLS omitted', test: privacy, pattern: '^bill context migration', failure: 'context audit table requires deliberate RLS' },
  { id: 'context-table-acl-omitted', file: migration, before: 'REVOKE ALL ON maintenance_bill_context_events FROM PUBLIC, anon, authenticated;', after: '-- ACL omitted', test: privacy, pattern: '^bill context migration', failure: 'direct client ACL must deny context audit table' },
  { id: 'context-sequence-acl-omitted', file: migration, before: 'REVOKE ALL ON SEQUENCE maintenance_bill_context_events_id_seq FROM PUBLIC, anon, authenticated;', after: '-- sequence ACL omitted', test: privacy, pattern: '^bill context migration', failure: 'direct client ACL must deny context audit sequence' },
  { id: 'context-permissive-policy', file: migration, before: 'ON maintenance_bill_context_events AS RESTRICTIVE', after: 'ON maintenance_bill_context_events AS PERMISSIVE', test: privacy, pattern: '^bill context migration', failure: 'restrictive context RLS must deny an accidental permissive grant' },
  { id: 'context-audit-update-allowed', file: migration, before: 'BEFORE UPDATE OR DELETE ON maintenance_bill_context_events', after: 'BEFORE DELETE ON maintenance_bill_context_events', test: privacy, pattern: '^bill context migration', failure: 'context audit cannot silently rewrite prior selection' },
  { id: 'context-save-failure-dismissed', file: 'src/renderer/src/components/BillContext.tsx', before: 'catch (e) { setSaveError(operationErrorMessage(e)) }', after: "catch (e) { if (operationErrorMessage(e).includes('unavailable')) setSelection(null); else setSaveError(operationErrorMessage(e)) }", test: native, pattern: '^native explicit', failure: 'real failed context save must retain the form' },
  { id: 'eager-project-context', file: 'src/renderer/src/components/VehicleStays.tsx', before: '<StayHistory history={h} projectId={id} /><Button', after: '<StayHistory history={h} projectId={id} /><HistoricalBillContext vehicleId={h.vehicle.id} projectId={id} /><Button', test: 'test/e2e/billContextProjectRefresh.ts', pattern: '^project bill context', failure: 'project context must wait for explicit vehicle selection' },
  { id: 'project-refresh-propagation', file: 'src/renderer/src/components/VehicleStays.tsx', before: 'projectId={id} refresh={contextRefresh}', after: 'projectId={id}', test: 'test/e2e/billContextProjectRefresh.ts', pattern: '^project refresh', failure: 'project refresh must refresh invalidated selected bill context' }
]

const phase = process.env.DIGINEXT_BILL_CONTEXT_PHASE ?? 'baseline'
assert.ok(['baseline', 'mutate'].includes(phase))
const preliminary = process.env.DIGINEXT_BILL_CONTEXT_PRELIMINARY === 'true'
if (!preliminary) assert.deepEqual(migrations.map(m => m.version), Array.from({ length: 11 }, (_, i) => i + 1), 'final release requires checked ordered migrations1–11')
const path = process.env.DIGINEXT_BILL_CONTEXT_REPORT_DIRECTORY
assert.ok(path && isAbsolute(path), 'select an absolute owned report directory')
const directory = resolve(path), identity = sourceIdentity(), hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')
for (const p of plans) assert.equal(readFileSync(p.file, 'utf8').split(p.before).length, 2, `unique mutation anchor ${p.id}`)
if (phase === 'baseline') { mkdirSync(directory); writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)) }
const environment = { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm', PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH }
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
const frozen = mkdtempSync(join(tmpdir(), 'diginext19-qualification-')), workspace = join(frozen, 'source')
const run = (name: string, files: string[], pattern?: string) => runHeavyChild({ cwd: workspace, directory, name, environment, timeout: 660000,
  args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`, JSON.stringify(['--import', 'tsx', '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...files])] })
try {
  copyMutationWorkspace(workspace, identity.inputs)
  const baselinePath = join(directory, 'baseline.json')
  if (phase === 'baseline') {
    const report = { identity: identity.inputTreeSha256, preliminary, limitation: preliminary ? 'Owned disposable9→11 qualification only; checked10 and final combined qualification outstanding.' : 'Local Linux qualification only.', groups: [] as unknown[], complete: false }
    const checks = runHeavyChild({ cwd: workspace, directory, name: 'checks', environment, timeout: 720000, args: ['--import', 'tsx', 'test/support/billContextChecks.ts'] })
    report.groups.push({ name: 'checks', status: checks.result.status, lease: checks.lease, logSha256: hash(checks.output) }); writeFileSync(baselinePath, JSON.stringify(report, null, 2)); assert.equal(checks.result.status, 0, 'safe checks must pass')
    const groups = [
      { name: 'context-http', count: 7, files: [http, invalidation, privacy, 'test/integration/billContextOriginal.ts'], pattern: undefined as string | undefined },
      { name: 'context-native', count: 5, files: [native, 'test/e2e/billContextProjectRefresh.ts'], pattern: undefined as string | undefined },
      ...(!preliminary ? [
        { name: 'affected17-http', count: 6, files: ['test/integration/maintenance.ts'], pattern: undefined },
        { name: 'affected17-native', count: 5, files: ['test/e2e/maintenance.ts'], pattern: undefined },
        { name: 'checked18-http-recovery', count: 7, files: ['test/integration/billOriginals.ts', 'test/integration/billOriginalRecovery.ts'], pattern: undefined },
        { name: 'checked18-native', count: 4, files: ['test/e2e/billOriginals.ts'], pattern: undefined },
        { name: 'ordered-upgrades', count: 5, files: ['test/integration/postgresUpgrades.ts', 'test/e2e/postgresUpgrades.ts'], pattern: undefined },
        { name: 'affected15-http', count: 4, files: ['test/integration/vehicleStays.ts'], pattern: '^vehicle transfer return|^legacy unknown|^movement requests|^conflicting backdate' },
        { name: 'affected15-native', count: 1, files: ['test/e2e/vehicleStays.ts'], pattern: '^native vehicle assignment' }
      ] : [])
    ]
    for (const group of groups) {
      const child = run(group.name, group.files, group.pattern)
      report.groups.push({ ...group, status: child.result.status, lease: child.lease, logSha256: hash(child.output) }); writeFileSync(baselinePath, JSON.stringify(report, null, 2))
      assert.equal(child.result.status, 0, `baseline ${group.name} must pass`); assert.match(child.output, new RegExp(`tests ${group.count}\\b`)); assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false)
      console.log(`GREEN ${group.name}: ${group.count}`)
    }
    report.complete = true; writeFileSync(baselinePath, JSON.stringify(report, null, 2))
  } else {
    const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')); assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256); assert.equal(baseline.preliminary, preliminary)
    const report = { identity: identity.inputTreeSha256, preliminary, scope: 'Ticket19 hand-seeded historical context, selection/invalidation, privacy, native failure and original vehicle counting critical rules; no attachment implementation.', mutations: [] as unknown[], complete: false }
    for (const plan of plans) {
      const target = join(workspace, plan.file), original = readFileSync(target, 'utf8'); writeFileSync(target, original.replace(plan.before, plan.after))
      try {
        const child = run(plan.id, [plan.test], plan.pattern), executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
        const outcome = child.result.status === 124 ? 'timed-out' : /deadlock detected|Owned .*cleanup failed|Owned Auth fixture creation failed/i.test(child.output) ? 'invalid' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
        report.mutations.push({ ...plan, outcome, executed, originalSha256: hash(original), transformedSha256: hash(readFileSync(target)), logSha256: hash(child.output), lease: child.lease })
        writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); console.log(`${outcome}: ${plan.id}`)
      } finally { writeFileSync(target, original) }
    }
    report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); assert.equal(report.mutations.every(m => Reflect.get(m as object, 'outcome') === 'killed'), true, 'every critical mutant needs its intended assertion kill')
  }
  assert.deepEqual(sourceIdentity().inputs, identity.inputs, 'working technical inputs changed during qualification')
} finally { rmSync(frozen, { recursive: true, force: true }) }
