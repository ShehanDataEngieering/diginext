import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'

const http = 'test/integration/handoverEvidence.ts'
const native = 'test/e2e/handoverEvidence.ts'
type Mutant = { id: string; file: string; before: string; after: string; test: string; pattern: string; failure: string; extra?: { before: string; after: string }[] }
const plans: Mutant[] = [
 { id: 'wrong-source-lookup', file: 'src/service/workbookOperations.ts', before: 'const unit = entry.original ?? entry.recovered', after: 'const unit = (await listItemUnits(db, { projectId: saved.projectId })).find((unit) => unit.id === entry.unitId)', test: 'test/e2e/workbookService.ts', pattern: '^native imported inventory closes', failure: 'completed export must retain audit evidence' },
 { id: 'snapshot-replaced-by-current', file: 'src/main/db/repositories/handovers.ts', before: 'if (snapshot) return snapshot.payload as Handover', after: 'if (snapshot) return { ...(snapshot.payload as Handover), items: handover.items, projectName: handover.projectName }', test: native, pattern: '^native historical report', failure: 'historical public facts must remain immutable' },
 { id: 'legacy-fabrication', file: 'src/main/db/repositories/handovers.ts', before: "state: 'legacy', capturedAt: null", after: "state: 'captured', capturedAt: new Date().toISOString()", test: http, pattern: '^legacy handovers', failure: 'legacy current data must never masquerade' },
 { id: 'referenced-object-deletion', file: 'src/main/db/repositories/photoObjects.ts', before: 'UNION ALL SELECT 1 FROM handover_snapshot_photos WHERE reference = ?', after: 'UNION ALL SELECT 1 FROM handover_snapshot_photos WHERE reference = ? AND false', test: http, pattern: '^captured evidence pins', failure: 'snapshot must prevent deletion' },
 { id: 'completion-receipt-transaction', file: 'src/service/unitOperation.ts', before: 'const result = await execute(tx, prepared)', after: 'const result = await execute(db, prepared)', test: http, pattern: '^snapshot completion rolls back all public state for receipt', failure: 'failed evidence capture must roll back movement project metadata snapshot and receipt' },
 { id: 'retry-receipt-disabled', file: 'src/service/unitOperation.ts', before: 'if (!prior) return null', after: 'if (!prior || operation === "handovers.create") return null', test: http, pattern: '^snapshot completion rolls back all public state for late', failure: 'completion replay must return the original snapshot' },
 { id: 'unverified-evidence-access', file: 'src/service/server.ts', before: 'const entryActor = await getVerifiedEmail(token, options.auth)', after: "const entryActor = operation.kind === 'handovers.list' || operation.kind === 'workbooks.handover' ? 'synthetic@example.com' : await getVerifiedEmail(token, options.auth)", test: http, pattern: '^captured evidence pins', failure: 'unauthorized evidence access must be denied' },
 { id: 'missing-original-bytes-accepted', file: 'src/service/handoverEvidence.ts', before: 'if (!photos || !await photos.read(reference))', after: 'if (!photos || (!await photos.read(reference) && false))', test: http, pattern: '^snapshot completion rolls back all public state for missing', failure: 'completion must fail when original evidence cannot be committed' },
 { id: 'gallery-order-reversed', file: 'src/service/handoverEvidence.ts', before: 'units.push({ unitId: original.id, original,', after: 'original.photoRefs.reverse(); units.push({ unitId: original.id, original,', test: native, pattern: '^native historical report', failure: 'Expected values to be strictly deep-equal' },
 { id: 'original-metadata-overwritten', file: 'src/service/handoverEvidence.ts', before: 'units.push({ unitId: original.id, original,', after: 'original.remarks = item.remarks ?? original.remarks; units.push({ unitId: original.id, original,', test: native, pattern: '^native historical report', failure: 'Original inspection' },
 { id: 'snapshot-overwrite-enabled', file: 'src/main/db/migrations/handoverEvidence.ts', before: 'CREATE TRIGGER immutable_handover_snapshot BEFORE UPDATE OR DELETE', after: 'CREATE TRIGGER immutable_handover_snapshot BEFORE DELETE', test: http, pattern: '^migration8 protects', failure: 'completed snapshots must reject overwrite' },
 { id: 'snapshot-acl-omitted', file: 'src/main/db/migrations/handoverEvidence.ts', before: 'REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;', after: '-- regression omitted revoke', test: http, pattern: '^migration8 protects', failure: 'direct client ACL must deny snapshot reads' },
 { id: 'snapshot-rls-disabled', file: 'src/main/db/migrations/handoverEvidence.ts', before: 'ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;', after: '-- regression omitted RLS', test: http, pattern: '^migration8 protects', failure: 'new evidence tables require deliberate RLS' },
 { id: 'snapshot-restrictive-policy', file: 'src/main/db/migrations/handoverEvidence.ts', before: 'AS RESTRICTIVE FOR ALL', after: 'AS PERMISSIVE FOR ALL', test: http, pattern: '^migration8 protects', failure: 'restrictive service policy must deny' },
 { id: 'cleanup-reservation-ignored', file: 'src/main/db/repositories/photoObjects.ts', before: "if (await db.queryOne('SELECT reference FROM photo_object_deletions WHERE reference = ?', [reference]))", after: "if (await db.queryOne('SELECT reference FROM photo_object_deletions WHERE reference = ? AND false', [reference]))", test: http, pattern: '^real cleanup-first', failure: 'cleanup reservation must reject completion' }
]
plans.push(
 { id: 'capture-reference-recheck', file: 'src/service/handoverEvidence.ts', before: 'references.some((reference) => !verifiedReferences.verified.has(reference))', after: 'false', test: http, pattern: '^gallery changes during', failure: 'locked capture must reject newly unverified gallery references' },
 { id: 'storage-under-assignment-lock', file: 'src/service/handoverOperations.ts', before: 'verifiedReferences: await validateHandoverPhotos(db, input, photos)', after: 'verifiedReferences: new Set<string>()',
   extra: [{ before: 'const { person, verifiedReferences } = prepared', after: 'const { person } = prepared; const verifiedReferences = await validateHandoverPhotos(tx, input, photos)' }],
   test: http, pattern: '^slow original-byte', failure: 'Storage validation must not hold the global equipment movement lock' }
)
const groups = [
 { name: 'evidence-http', count: 11, files: [http] },
 { name: 'evidence-native', count: 1, files: [native] },
 { name: 'affected-workbook-http', count: 6, files: ['test/integration/workbookService.ts'] },
 { name: 'affected-workbook-native', count: 7, files: ['test/e2e/workbookService.ts'] },
 { name: 'affected-photo-http', count: 9, files: ['test/integration/photoService.ts'] },
 { name: 'affected-photo-native', count: 15, files: ['test/e2e/photoService.ts'] },
 { name: 'equipment-http', count: 27, files: ['test/integration/unitStays.ts'] },
 { name: 'upgrades', count: 5, files: ['test/integration/postgresUpgrades.ts', 'test/e2e/postgresUpgrades.ts'] },
 { name: 'public-boundary', count: 7, files: ['test/e2e/publicDesktop.ts', 'test/e2e/publicPackage.ts', 'test/integration/publicAccess.ts', 'test/integration/publicConfiguration.ts'] }
]
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
const directory = resolve(process.env.DIGINEXT_HANDOVER_REPORT_DIRECTORY ?? 'output/testing/ticket13/qualification')
const phase = process.env.DIGINEXT_HANDOVER_PHASE ?? 'all'
assert.ok(['all', 'baseline', 'mutate'].includes(phase))
const identity = sourceIdentity()
if (phase !== 'mutate') { mkdirSync(directory); writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2)) }
const apply = (source: string, plan: Mutant) => { for (const change of [plan, ...(plan.extra ?? [])]) { assert.equal(source.split(change.before).length, 2, `unique mutation anchor ${plan.id}`); source = source.replace(change.before, change.after) } return source }
for (const plan of plans) apply(readFileSync(plan.file, 'utf8'), plan)
const frozen = mkdtempSync(join(tmpdir(), 'diginext13-qualification-'))
const workspace = join(frozen, 'source')
const environment = { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'),
 TZ: 'Europe/Stockholm', PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH }
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
const run = (name: string, files: string[], pattern?: string) => runHeavyChild({ cwd: workspace, directory, name, timeout: 900_000,
 environment: name === 'public-boundary' ? { ...environment, DIGINEXT_PUBLIC_PACKAGE_ARTIFACT_DIRECTORY: join(directory, 'accepted-package') } : environment,
 args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit'});process.exitCode=r.status??1`, JSON.stringify(['--import', 'tsx', '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...files])] })
try {
 copyMutationWorkspace(workspace, identity.inputs)
 const baselinePath = join(directory, 'baseline.json')
 if (phase !== 'mutate') {
  const report = { identity: identity.inputTreeSha256, groups: [] as unknown[], complete: false }
  for (const group of groups) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   const child = run(group.name, group.files)
   report.groups.push({ ...group, status: child.result.status, lease: child.lease, logSha256: hash(child.output) })
   writeFileSync(baselinePath, JSON.stringify(report, null, 2))
   assert.equal(child.result.status, 0, `baseline ${group.name} must pass`)
   assert.match(child.output, new RegExp(`tests ${group.count}\\b`))
   assert.equal(/(?:skipped|cancelled) [1-9]/.test(child.output), false)
   console.log(`GREEN ${group.name}: ${group.count}`)
  }
  report.complete = true; writeFileSync(baselinePath, JSON.stringify(report, null, 2))
 }
 if (phase !== 'baseline') {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256)
  const report = { identity: identity.inputTreeSha256, scope: 'Ticket13 hand-seeded critical rules only', mutations: [] as unknown[], complete: false }
  for (const plan of plans) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   const path = join(workspace, plan.file); const original = readFileSync(path, 'utf8')
   writeFileSync(path, apply(original, plan))
   try {
    const child = run(plan.id, [plan.test], plan.pattern)
    const executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome = child.result.status === 124 ? 'timed-out' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
    report.mutations.push({ ...plan, outcome, executed, originalSha256: hash(original), transformedSha256: hash(readFileSync(path)), logSha256: hash(child.output), lease: child.lease })
    writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); console.log(`${outcome}: ${plan.id}`)
   } finally { writeFileSync(path, original) }
  }
  report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
  assert.equal(report.mutations.every((m) => Reflect.get(m as object, 'outcome') === 'killed'), true, 'every critical non-equivalent mutant requires its intended kill')
 }
 assert.deepEqual(sourceIdentity().inputs, identity.inputs)
} finally { rmSync(frozen, { recursive: true, force: true }) }
