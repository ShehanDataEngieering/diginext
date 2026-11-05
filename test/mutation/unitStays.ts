import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { sourceIdentity } from '../support/sourceIdentity'
import { classifyMutation } from '../support/mutationResult'
import { runHeavyChild } from '../support/heavyLease'

type Change = { file: string; before: string; after: string; start?: string; end?: string }
type Mutant = { id: string; changes: Change[]; file: string; pattern: string; failure: string }
const stays = 'src/service/unitStayOperations.ts'
const importer = 'src/main/excel/importAndReconcile.ts'
const policy = 'src/main/db/migrations/unitProjectHistory.ts'
const serviceTest = 'test/integration/unitStays.ts'
const nativeTest = 'test/e2e/unitStays.ts'
const plans: Mutant[] = []
const add = (id: string, pattern: string, failure: string, changes: Change[], file = serviceTest): void => { plans.push({ id, pattern, failure, changes, file }) }
const change = (before: string, after: string, start?: string, end?: string, file = stays): Change => ({ file, before, after, start, end })

add('creation-history', '^native assigned unit exposes', 'Unit project stays', [change('await appendUnitMovement(tx, created.id, input.assignedProjectId, event, actor, person, now)', 'void event', 'export async function createUnitWithHistory', 'export async function appendUnitMovement')], nativeTest)
add('edit-history', '^editing assignment records', 'edit must append one movement', [change('if (target !== previous.assignedProjectId) await appendUnitMovement(tx, id, target, input.movement, actor, person, now)', 'void target', undefined, undefined, 'src/service/itemUnitOperations.ts')])
add('bulk-history', '^bulk transfer and explicit return', 'bulk transfer must append history for every', [change('await appendUnitMovement(tx, id, input.toProjectId, { ...batch, ...source }, actor, person, now)', 'void source', 'export async function moveUnitsWithHistory', 'export async function changeProjectStatusWithHistory')])
add('workbook-existing-history', '^workbook reconciliation records', 'workbook transfer must not bypass movement history', [change('await movement.record(tx, existingUnit.id, projectId)', 'void movement', undefined, undefined, importer)])
add('workbook-new-serial-history', '^workbook reconciliation records', 'new serialized and manual import identities require one initial stay', [change('await movement.record(tx, created.lastInsertRowid, projectId, true)', 'void movement', 'if (!existingUnit)', 'if (existingUnit.assignedProjectId', importer)])
add('workbook-new-manual-history', '^workbook reconciliation records', 'new serialized and manual import identities require one initial stay', [change('await movement.record(tx, created.lastInsertRowid, projectId, true)', 'void movement', 'if (delta > 0)', '} else if (delta < 0)', importer)])
add('manual-reduction-history', '^manual quantity reduction', 'Expected values to be strictly equal', [change('await movement.record(tx, u.id, null)', 'void movement', undefined, undefined, importer)])
add('closeout-history', '^handover closeout records', 'handover return must append history', [change('await appendUnitMovement(operationTx, id, target, { ...batch, ...source }, actor, person, now)', 'void source', undefined, undefined, 'src/service/handoverOperations.ts')])
add('archive-history', '^project archive returns', 'archive must append equipment return history', [change('await appendUnitMovement(tx, Number(row.id), null, { ...batch, ...source }, actor, person, now)', 'void source', 'export async function changeProjectStatusWithHistory', 'function compareEvents')])
add('edit-revision', '^stale edit cannot', 'same-destination edit must reject stale revision with matching source', [change('unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId', 'unit.assignedProjectId !== source.fromProjectId', 'export function assertUnitSource', 'export async function resolveUnitPerson')])
add('edit-source', '^stale edit cannot', 'same-destination edit must reject stale source with current revision', [change('unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId', 'unit.movementRevision !== source.expectedRevision', 'export function assertUnitSource', 'export async function resolveUnitPerson')])
add('noop-revision', '^missing actual event facts', 'no-op batch must reject stale revision before skipping', [change('unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId', 'unit.assignedProjectId !== source.fromProjectId', 'export async function moveUnitsWithHistory', 'export async function changeProjectStatusWithHistory')])
add('noop-source', '^missing actual event facts', 'no-op batch must reject stale source before skipping', [change('unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId', 'unit.movementRevision !== source.expectedRevision', 'export async function moveUnitsWithHistory', 'export async function changeProjectStatusWithHistory')])
add('concurrent-consumption', '^concurrent equipment requests', 'only one concurrent completion may consume the source revision', [change('event.expectedRevision !== history.revision || event.fromProjectId !== source', 'false', 'export async function appendUnitMovement', 'export async function moveUnitsWithHistory'), change('unit.movementRevision !== source.expectedRevision || unit.assignedProjectId !== source.fromProjectId', 'false', 'export async function moveUnitsWithHistory', 'export async function changeProjectStatusWithHistory')])
add('completion-replay', '^completed batch retry', 'exact completed retry must succeed', [change('if (!prior) return null', 'if (!prior || requestId.length > 0) return null', undefined, undefined, 'src/service/unitOperation.ts')])
add('request-payload-conflict', '^completed batch retry', 'same request ID with changed payload must conflict', [change("prior.operation !== operation || !isDeepStrictEqual(prior.request_payload, canonicalPayload)", 'false', undefined, undefined, 'src/service/unitOperation.ts')])
add('operation-transaction', '^qualified mid-batch database fault', 'failed batch must roll back the full public inventory and history state', [change('const result = await execute(tx, prepared)', 'const result = await execute(db, prepared)', undefined, undefined, 'src/service/unitOperation.ts')])
add('inclusive-days', '^bulk transfer and explicit return', 'repeat visits remain separate and same-day stays count zero', [change('/ 86_400_000', '/ 86_400_000 + 1')])
add('ongoing-days', '^ongoing equipment days', 'Expected values to be strictly equal', [change('movements[index + 1]?.eventDate ?? today', 'movements[index + 1]?.eventDate ?? arrival.eventDate!')])
add('stockholm-calendar', '^ongoing equipment days', 'Stockholm civil today must differ from UTC', [change("timeZone: 'Europe/Stockholm'", "timeZone: 'UTC'")])
add('unknown-days', '^migration preserves legacy unknown', 'unknown duration must never become zero', [change('days: arrival.eventDate === null ? null :', 'days: arrival.eventDate === null ? 0 :')])
add('incomplete-totals', '^migration preserves legacy unknown', 'Expected values to be strictly deep-equal', [change('incomplete: earlierHistoryUnknown', 'incomplete: false'), change('if (stay.days === null) total.incomplete = true', 'if (stay.days === null) total.incomplete = false')])
add('repeated-visits', '^bulk transfer and explicit return', 'repeat visits remain separate and same-day stays count zero', [change('const stays = movements.flatMap((arrival, index) => arrival.toProjectId === null ? [] :', 'const stays = movements.flatMap((arrival, index) => arrival.toProjectId === null || movements.slice(0, index).some((m) => m.toProjectId === arrival.toProjectId) ? [] :')])
add('explicit-event-order', '^bulk transfer and explicit return', 'explicit event orders must preserve the entered values', [change('event.eventDate, event.eventOrder, JSON.stringify(person)', 'event.eventDate, event.eventOrder + 100, JSON.stringify(person)')])
add('conflicting-backdate', '^conflicting backdate requires', 'conflicting backdate must be refused before', [change('if (last && last.eventDate !== null &&', 'if (false && last && last.eventDate !== null &&')])
add('correction-originals', '^conflicting backdate requires', 'original movement must survive correction', [change('originalMovements, corrections, movements, stays, totals', 'originalMovements: movements, corrections, movements, stays, totals')])
add('correction-chain', '^conflicting backdate requires', 'correction must validate the full effective source chain', [change('m.fromProjectId !== source || m.fromProjectId === m.toProjectId', 'm.fromProjectId === m.toProjectId', 'async function correctUnit', 'export function resolveUnitStayOperation')])
add('correction-current-replay', '^saved correction retry exposes', 'correction replay must expose current public history', [change('replay: (tx) => getUnitHistory(tx, id, now)', 'replay: undefined', 'async function correctUnit', 'export function resolveUnitStayOperation')])
add('responsible-snapshot', '^responsible account snapshot', 'snapshot must come from trusted account provider', [change("return { kind: 'account', accountId: account.id, name: account.email }", "return { kind: 'account', accountId: account.id, name: person.name }")])
add('correction-responsible-snapshot', '^responsible account snapshot', 'correction snapshot must come from trusted account provider', [change("replacement = { ...replacement, assignedBy: person }", "replacement = { ...replacement, assignedBy: input.replacement!.assignedBy }", 'async function correctUnit', 'export function resolveUnitStayOperation')])
add('verified-actor', '^editing assignment records', 'actor must remain verified independently of responsible person', [change('JSON.stringify(person), event.reason, actor]', 'JSON.stringify(person), event.reason, person.name]')])
for (const channel of ['itemUnitsHistory', 'itemUnitsByProject', 'itemUnitsCorrect']) {
 add(`ipc-${channel}`, '^native equipment history IPC', 'unit history IPC must require verified desktop session', [change('const accessToken = await sessions.requireSession(event)', `const accessToken = channel === IPC_CHANNELS.${channel} ? '' : await sessions.requireSession(event)`, undefined, undefined, 'src/main/ipc/dataHandlers.ts')], nativeTest)
}
add('late-list-error', '^native failed movement retains', 'late list refresh must not erase failed movement error', [change('latestLoad.current += 1', 'void latestLoad', 'async function handleTransfer()', '\n  return (', 'src/renderer/src/pages/ItemUnitsPage.tsx')], nativeTest)
add('history-table-acl', '^unit history tables and sequences', 'new history table ACL must deny direct read', [change('REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;', '-- explicit table revocation removed', undefined, undefined, policy)], 'test/integration/publicAccess.ts')
add('history-sequence-acl', '^unit history tables and sequences', 'history sequence ACL must deny direct nextval', [change('REVOKE ALL ON SEQUENCE item_unit_movements_id_seq, item_unit_movement_corrections_id_seq FROM PUBLIC, anon, authenticated;', 'SELECT 1;', undefined, undefined, policy)], 'test/integration/publicAccess.ts')
add('history-restrictive-policy', '^unit history tables and sequences', 'restrictive history policy must hide existing rows', [change('AS RESTRICTIVE FOR ALL', 'AS PERMISSIVE FOR ALL', undefined, undefined, policy)], 'test/integration/publicAccess.ts')
add('create-revision', '^missing actual event facts', 'assigned creation must reject noninitial revision', [change('event.expectedRevision !== history.revision || event.fromProjectId !== source', 'event.fromProjectId !== source', 'export async function appendUnitMovement', 'export async function moveUnitsWithHistory')])
add('create-source', '^missing actual event facts', 'assigned creation must reject a forged initial source', [change('event.expectedRevision !== history.revision || event.fromProjectId !== source', 'event.expectedRevision !== history.revision', 'export async function appendUnitMovement', 'export async function moveUnitsWithHistory')])
add('edit-destination-noop-source', '^stale edit cannot', 'a consumed edit source must conflict', [change('if (input.movement) assertUnitSource(previous, input.movement)', 'void input.movement', undefined, undefined, 'src/service/itemUnitOperations.ts')])
add('workbook-destination-noop-source', '^stale workbook intent', 'a consumed workbook source must conflict', [change('if (!reconcileOnly && movement) for (const id of affectedIds) await movement.verify(tx, id)', 'void movement', undefined, undefined, importer)])
add('workbook-former-project-source', '^manual import detects', 'manual import must validate a captured source even after it left', [change('...(movement?.sources.filter((s) => s.fromProjectId === projectId).map((s) => s.unitId) ?? [])', '...[]', undefined, undefined, importer)])
add('archive-empty-source-set', '^archive rejects captured', 'empty current project must not accept a stale nonempty archive source set', [change('if (batch && batch.sources.length !== rows.length)', 'if (rows.length && batch && batch.sources.length !== rows.length)', 'export async function changeProjectStatusWithHistory', 'function compareEvents')])
add('one-provider-snapshot', '^one verified responsible snapshot', 'one complete equipment operation must resolve its responsible account only once', [change('actor, person, now)', 'actor, await resolveUnitPerson(batch.assignedBy, provider), now)', 'export async function moveUnitsWithHistory', 'export async function changeProjectStatusWithHistory')])
add('replay-before-provider', '^one verified responsible snapshot', 'completed retries must not look up a deleted responsible account', [change('if (completed) return replay(db, completed)', 'if (completed && requestId.length === 0) return replay(db, completed)', undefined, undefined, 'src/service/unitOperation.ts')])
add('concurrent-receipt-recheck', '^concurrent exact completion', 'concurrent exact retry must recheck the committed receipt after preparation', [change('if (prior) return replay(tx, prior)', 'if (prior && requestId.length === 0) return replay(tx, prior)', undefined, undefined, 'src/service/unitOperation.ts')])
add('provider-failure-completed-replay', '^concurrent exact completion', 'concurrent exact retry must replay after a qualified provider failure', [change('if (completedDuringLookup) return replay(db, completedDuringLookup)', 'if (completedDuringLookup && requestId.length === 0) return replay(db, completedDuringLookup)', undefined, undefined, 'src/service/unitOperation.ts')])
add('pending-correction-selection', '^native pending correction', 'pending correction must disable every correction selector', [change('disabled={correctionDisabled}', 'disabled={false}', undefined, undefined, 'src/renderer/src/components/UnitStays.tsx'), change('if (saving) return', 'void saving', undefined, undefined, 'src/renderer/src/components/UnitStays.tsx')], nativeTest)
add('annotation-revision-safety', '^workbook reconciliation records', 'annotation must not add movements or change revisions', [change("await tx.query(`UPDATE item_units SET ${setClauses.join(', ')} WHERE id = ?`, params)", "await tx.query(`UPDATE item_units SET ${setClauses.join(', ')}, movement_revision = movement_revision + 1 WHERE id = ?`, params)", 'if (reconcileOnly) {', 'return // skip the full add/transfer/delete reconciliation below', importer)])
add('history-row-security-enabled', '^unit history tables and sequences', 'restrictive history policy must hide existing rows', [change('ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;', '-- row security disabled', undefined, undefined, policy)], 'test/integration/publicAccess.ts')

const directory = resolve(process.env.DIGINEXT_UNIT_REPORT_DIRECTORY ?? 'output/testing/ticket12/qualification')
const phase = process.env.DIGINEXT_UNIT_MUTATION_PHASE ?? 'all'
assert.ok(['all', 'baseline', 'mutate'].includes(phase), 'select a declared qualification phase')
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const identity = sourceIdentity()
const baselinePath = join(directory, 'baseline.json')
if (phase !== 'mutate') {
 mkdirSync(directory, { recursive: false })
 writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2) + '\n')
}
const selectedIds = process.env.DIGINEXT_UNIT_MUTANT_IDS?.split(',')
if (selectedIds) assert.ok(selectedIds.length && new Set(selectedIds).size === selectedIds.length && selectedIds.every((id) => plans.some((p) => p.id === id)), 'selected mutations must be distinct declared IDs')
const selected = selectedIds ? plans.filter((p) => selectedIds.includes(p.id)) : plans
const apply = (source: string, c: Change): string => {
 const start = c.start ? source.indexOf(c.start) : 0
 assert.ok(start >= 0, 'mutation scope start must exist')
 if (c.start) assert.equal(source.split(c.start).length, 2, 'mutation scope start must be unique')
 const end = c.end ? source.indexOf(c.end, start + (c.start?.length ?? 0)) : source.length
 assert.ok(end > start, 'mutation scope end must follow start')
 const scoped = source.slice(start, end)
 assert.equal(scoped.split(c.before).length, 2, `mutation anchor must occur exactly once in scope: ${c.before}`)
 return source.slice(0, start) + scoped.replace(c.before, c.after) + source.slice(end)
}
// All anchors are checked before any fixture or native child is started.
for (const mutant of plans) {
 const files = new Map<string, string>()
 for (const c of mutant.changes) files.set(c.file, apply(files.get(c.file) ?? readFileSync(c.file, 'utf8'), c))
}
const frozen = mkdtempSync(join(tmpdir(), 'diginext12-qualified-'))
const baselineGroups = [
 { name: 'equipment-http', count: 27, files: [serviceTest] },
 { name: 'equipment-native', count: 9, files: [nativeTest] },
 { name: 'public-boundary', count: 7, files: ['test/e2e/publicDesktop.ts', 'test/e2e/publicPackage.ts', 'test/integration/publicAccess.ts', 'test/integration/publicConfiguration.ts'] }
]
const environment = { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local',
 DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm',
 PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH }
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
const run = (workspace: string, name: string, files: string[], pattern?: string) => runHeavyChild({ cwd: workspace, directory, name, timeout: 600_000,
 environment: name === 'public-boundary' ? { ...environment, DIGINEXT_PUBLIC_PACKAGE_ARTIFACT_DIRECTORY: join(directory, 'accepted-package') } : environment,
 args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`, JSON.stringify(['--import', 'tsx', '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...files])] })
try {
 const workspace = join(frozen, 'source')
 copyMutationWorkspace(workspace, identity.inputs)
 if (phase !== 'mutate') {
  const report = { scope: 'Ticket12 equipment public HTTP/native paths and combined public startup/policies/package', identity: identity.inputTreeSha256, groups: [] as unknown[], complete: false }
  for (const group of baselineGroups) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs, 'qualification source must remain frozen')
   const child = run(workspace, group.name, group.files)
   report.groups.push({ ...group, status: child.result.status, lease: child.lease, logSha256: hash(child.output) })
   writeFileSync(baselinePath, JSON.stringify(report, null, 2) + '\n')
   assert.equal(child.result.status, 0, `unmodified ${group.name} baseline must pass`)
   assert.match(child.output, new RegExp(`tests ${group.count}\\b`), 'baseline must execute every declared case')
   assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false, 'baseline must have no skipped/cancelled targets')
  }
  report.complete = true
  writeFileSync(baselinePath, JSON.stringify(report, null, 2) + '\n')
  console.log('BASELINE GREEN: 43 declared equipment and public-boundary cases')
 }
 if (phase !== 'baseline') {
  const accepted = JSON.parse(readFileSync(baselinePath, 'utf8'))
  assert.equal(accepted.complete, true, 'mutations require a completed accepted baseline')
  assert.equal(accepted.identity, identity.inputTreeSha256, 'mutations must use exact baseline source bytes')
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'input-map.json'), 'utf8')).inputs, identity.inputs)
  const path = join(directory, `mutations${selectedIds ? '-' + hash(selectedIds.join(',')).slice(0, 12) : ''}.json`)
  let report: { scope: string; identity: string; freshSelected: number; mutations: unknown[]; complete: boolean } = { scope: 'Scoped critical equipment mutants only; no whole-application score. Prior ticket mutants are separate evidence.', identity: identity.inputTreeSha256, freshSelected: selected.length, mutations: [], complete: false }
  assert.equal(require('node:fs').existsSync(path), false, 'preserve any earlier mutation report')
  for (const mutant of selected) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs, 'source inputs must remain frozen during mutations')
   const originals = new Map<string, string>()
   for (const c of mutant.changes) {
    const target = join(workspace, c.file)
    if (!originals.has(c.file)) originals.set(c.file, readFileSync(target, 'utf8'))
    writeFileSync(target, apply(readFileSync(target, 'utf8'), c))
   }
   try {
    const child = run(workspace, mutant.id, [mutant.file], mutant.pattern)
    const outcome = child.result.status === 124 ? 'timed-out' : classifyMutation(child.result, mutant.failure)
    const executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
    report.mutations.push({ ...mutant, outcome: executed ? outcome : 'uncovered', changedInputs: [...originals].map(([file, source]) => ({ file, originalSha256: hash(source), mutatedSha256: hash(readFileSync(join(workspace, file))) })), logSha256: hash(child.output), lease: child.lease, executed })
    writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
    console.log(`${executed ? outcome : 'uncovered'}: ${mutant.id}`)
   } finally { for (const [file, original] of originals) writeFileSync(join(workspace, file), original) }
  }
  report.complete = true
  writeFileSync(path, JSON.stringify(report, null, 2) + '\n')
  assert.equal(report.mutations.every((m) => Reflect.get(m as object, 'outcome') === 'killed'), true, 'each selected critical mutant needs its intended qualified kill')
 }
 assert.deepEqual(sourceIdentity().inputs, identity.inputs, 'qualification must finish with unchanged source')
} finally { rmSync(frozen, { recursive: true, force: true }) }
