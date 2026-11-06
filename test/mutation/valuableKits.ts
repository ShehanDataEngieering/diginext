import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { runHeavyChild } from '../support/heavyLease'
import { classifyMutation } from '../support/mutationResult'
import { migrations } from '../../src/main/db/migrations'

type Mutant = { id: string; file: string; before: string; after: string; test: string; pattern: string; failure: string; environment?: NodeJS.ProcessEnv; extra?: { before: string; after: string }[] }
const movement = 'test/integration/valuableMovements.ts', accounts = 'test/integration/valuableAccounts.ts', boundaries = 'test/integration/valuableBoundaries.ts', schema = 'test/integration/valuableSchema.ts', failures = 'test/integration/valuableFailures.ts', authority = 'test/integration/valuableKits.ts', native = 'test/e2e/valuableJourney.ts'
const plans: Mutant[] = [
 { id: 'overview-photo-required', file: 'src/service/kitChecks.ts', before: 'input.photoRefs.length === 0', after: 'false', test: movement, pattern: '^required overview photo', failure: 'overview photo must independently prevent' },
 { id: 'clear-overview-confirmation', file: 'src/service/kitChecks.ts', before: '!input.overviewConfirmed', after: 'false', test: movement, pattern: '^required overview photo', failure: 'clear confirmation must independently prevent' },
 { id: 'every-expected-component', file: 'src/service/kitChecks.ts', before: "?.status ?? 'unchecked' as const", after: "?.status ?? 'present' as const", test: movement, pattern: '^required overview photo', failure: 'expected component must independently prevent' },
 { id: 'damaged-outgoing-requires-approval', file: 'src/service/kitChecks.ts', before: "if (toProjectId !== null && (!check.complete || check.problems.length > 0) && !check.exception)", after: 'if (toProjectId !== null && !check.complete && !check.exception)', test: movement, pattern: '^required overview photo', failure: 'damaged kit must independently prevent' },
 { id: 'problematic-return-hold', file: 'src/service/kitChecks.ts', before: 'if (toProjectId === null && (!check.complete || check.problems.length > 0))', after: 'if (toProjectId === null && !check.complete)', test: movement, pattern: '^complete kit outgoing', failure: 'missing returned component creates a persistent Review Hold' },
 { id: 'incomplete-return-hold', file: 'src/service/kitChecks.ts', before: 'if (toProjectId === null && (!check.complete || check.problems.length > 0))', after: 'if (toProjectId === null && check.problems.length > 0)', test: 'test/integration/valuableReturn.ts', pattern: '^physical return survives', failure: 'incomplete physical return must create a Review Hold' },
 { id: 'held-reassignment', file: 'src/service/kitChecks.ts', before: 'if (toProjectId !== null) await assertNoKitHold(db, unit.id)', after: '// regression: hold guard omitted', test: movement, pattern: '^complete kit outgoing', failure: 'a fresh complete check cannot automatically clear a hold' },
 { id: 'alternate-entrypoint-core-guard', file: 'src/service/unitStayOperations.ts', before: 'await enforceKitMovement(tx, history.unit, toProjectId, { ...event, assignedBy: person }, actor)', after: '// regression: core check hook omitted', test: movement, pattern: '^valuable outgoing cannot', failure: 'valuable outgoing must refuse an assignment without its required condition check' },
 { id: 'exception-reviewer-authority', file: 'src/service/valuableOperations.ts', before: 'await requireKitReviewer(tx, prepared.verified!, authority)', after: '// regression: exception authority omitted', test: boundaries, pattern: '^valuable requirements and holds', failure: 'ordinary staff cannot forge exception approval' },
 { id: 'revoked-reviewer', file: 'src/service/kitAuthority.ts', before: 'ORDER BY issuer, subject, id DESC', after: 'ORDER BY issuer, subject, id ASC', test: accounts, pattern: '^reviewer appointment revocation', failure: 'revoked reviewer cannot retain a stale token grant' },
 { id: 'appointment-avishka-only', file: 'src/service/kitAuthority.ts', before: 'if (!isKitOwner(verified, authority))', after: 'if (false)', extra: [{ before: 'if (!(await kitCapabilities(tx, verified, authority)).canAppoint)', after: 'if (false)' }], test: authority, pattern: '^trusted kit authority', failure: 'ordinary staff cannot appoint itself' },
 { id: 'issuer-binding', file: 'src/service/kitAuthority.ts', before: 'principal?.issuer === authority.issuer && principal.subject === authority.subject', after: '!!principal && principal.subject === authority.subject', test: accounts, pattern: '^kit authority fails closed for issuer binding$', failure: 'missing or mismatched issuer/subject cannot bootstrap authority' },
 { id: 'immutable-subject-binding', file: 'src/service/kitAuthority.ts', before: 'principal?.issuer === authority.issuer && principal.subject === authority.subject', after: 'principal?.issuer === authority.issuer', test: authority, pattern: '^trusted kit authority', failure: 'ordinary matching-issuer subject receives no appointment authority' },
 { id: 'missing-authority-fail-closed', file: 'src/service/kitAuthority.ts', before: 'return !!authority?.issuer && !!authority.subject', after: 'if (!authority) return true\n  return !!authority?.issuer && !!authority.subject', test: accounts, pattern: '^kit authority fails closed for missing binding$', failure: 'missing or mismatched issuer/subject cannot bootstrap authority' },
 { id: 'protected-password-reset', file: 'src/service/kitAuthority.ts', before: 'if (protectedTarget && !capabilities.canAppoint && verified.subject !== target)', after: 'if (false)', test: accounts, pattern: '^reviewer appointment revocation', failure: 'ordinary staff cannot take over or disable/delete a protected principal' },
 { id: 'protected-target-owner-allowed', file: 'src/service/kitAuthority.ts', before: 'protectedTarget && !capabilities.canAppoint && verified.subject !== target', after: 'protectedTarget && !capabilities.canAppoint', test: accounts, pattern: '^reviewer appointment revocation', failure: 'verified protected account owner may reset its own password' },
 { id: 'completed-account-change-invalidates-lookup', file: 'src/service/kitAuthority.ts', before: 'current.version === principal.accountVersion', after: 'true', test: 'test/integration/valuableAccountRace.ts', pattern: '^a protected account change', failure: 'completed account mutation must invalidate earlier principal verification before the kit write' },
 { id: 'target-change-invalidates-designation', file: 'src/service/kitAuthority.ts', before: 'actualTarget.version !== targetState.version', after: 'false', test: 'test/integration/valuableAccountRace.ts', pattern: '^reviewer designation rejects', failure: 'designation must reject a completed password mutation after the target verification began' },
 { id: 'snapshot-overwrite', file: 'src/main/db/migrations/valuableKits.ts', before: 'CREATE TRIGGER immutable_${table} BEFORE UPDATE OR DELETE', after: 'CREATE TRIGGER immutable_${table} BEFORE DELETE', test: schema, pattern: '^private kit tables', failure: 'completed kit checks cannot be overwritten' },
 { id: 'original-byte-ownership', file: 'src/main/db/repositories/photoObjects.ts', before: 'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ?', after: 'UNION ALL SELECT 1 FROM kit_check_photos WHERE reference = ? AND false', test: movement, pattern: '^complete kit outgoing', failure: 'completed kit evidence owns original photos indefinitely' },
 { id: 'cleanup-reservation-revalidation', file: 'src/main/db/repositories/photoObjects.ts', before: 'await protectPhotoReferences(db, [reference]); owned.push(reference)', after: 'await Promise.resolve(); owned.push(reference)', test: failures, pattern: '^cleanup winning after real photo', failure: 'cleanup reservation must prevent a completed kit check from retaining deleted original bytes' },
 { id: 'locked-reference-revalidation', file: 'src/service/valuableOperations.ts', before: 'if (!prepared.references.has(ref) && !prepared.unavailable.has(ref))', after: 'if (false)', test: failures, pattern: '^slow real kit photo', failure: 'locked capture rejects newly unverified original gallery refs' },
 { id: 'completion-receipt-transaction', file: 'src/service/unitOperation.ts', before: 'const result = await execute(tx, prepared)', after: 'const result = await execute(db, prepared)', test: failures, pattern: '^valuable check receipt failure', failure: 'late check failure must roll back all public evidence and assignments' },
 { id: 'identical-completion-replay', file: 'src/service/unitOperation.ts', before: 'if (!prior) return null', after: 'if (!prior || operation.startsWith("valuable.move:")) return null', test: failures, pattern: '^valuable check receipt failure', failure: 'concurrent identical checks must return one logical completion' },
 { id: 'stale-return-preserved', file: 'src/service/valuableOperations.ts', before: 'if (checklistChanged && input.toProjectId !== null)', after: 'if (checklistChanged)', test: 'test/integration/valuableReturn.ts', pattern: '^physical return survives', failure: 'stale checklist must not discard a real physical return' },
 { id: 'kit-acl', file: 'src/main/db/migrations/valuableKits.ts', before: 'REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated;', after: '-- regression: revoke omitted', test: schema, pattern: '^private kit tables', failure: 'private kit ACL rejects direct client reads' },
 { id: 'kit-rls', file: 'src/main/db/migrations/valuableKits.ts', before: 'ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;', after: '-- regression: RLS omitted', test: schema, pattern: '^private kit tables', failure: 'kit tables require deliberate private RLS' },
 { id: 'kit-restrictive-policy', file: 'src/main/db/migrations/valuableKits.ts', before: 'AS RESTRICTIVE FOR ALL', after: 'AS PERMISSIVE FOR ALL', test: schema, pattern: '^private kit tables', failure: 'restrictive kit policy denies despite a permissive policy and grant' },
 { id: 'kit-sequence-acl', file: 'src/main/db/migrations/valuableKits.ts', before: 'REVOKE ALL ON SEQUENCE ${sequence} FROM PUBLIC, anon, authenticated', after: 'GRANT USAGE ON SEQUENCE ${sequence} TO anon, authenticated', test: schema, pattern: '^private kit tables', failure: 'private kit sequences reject direct client allocation' },
 { id: 'project-days-inclusive', file: 'src/service/unitStayOperations.ts', before: '/ 86_400_000\n', after: '/ 86_400_000 + 1\n', test: movement, pattern: '^complete kit outgoing', failure: 'project days are date differences with no inclusive extra day' },
 { id: 'valuable-session-clear-revokes-all', file: 'src/main/auth/desktopSessions.ts', before: 'clear(event: IpcMainInvokeEvent): void {\n    this.requireTrustedSender(event)\n    this.invalidate(event.sender)\n  }', after: 'clear(event: IpcMainInvokeEvent): void {\n    this.requireTrustedSender(event)\n    // regression: retain the existing verified token after clear\n  }', test: native, pattern: '^native valuable kit checklist', failure: 'every valuable preload capability revokes with the protected main session' },
 { id: 'unavailable-original-retention', file: 'src/service/kitChecks.ts', before: 'for (const reference of ownership.owned)', after: 'for (const reference of ownership.owned.filter((ref) => !check.unavailablePhotoRefs?.includes(ref)))', test: 'test/integration/valuableEvidenceReview.ts', pattern: '^a fresh submitted return', failure: 'transient unavailable return originals must remain owned indefinitely' },
 { id: 'inactive-reviewer-revocation', file: 'src/service/kitAuthority.ts', before: 'if (input.designated && (!target || target.disabled))', after: 'if (!target || target.disabled)', extra: [{ before: 'const target = input.designated ? await createUserManagement(provider!).getUser(input.subject) : null', after: 'const target = await createUserManagement(provider!).getUser(input.subject)' }], test: 'test/integration/valuableReviewFixes.ts', pattern: '^Avishka can revoke', failure: 'Avishka must be able to remove the designation of an inactive reviewer' },
 { id: 'canonical-completed-responsible-person', file: 'src/service/valuableOperations.ts', before: 'movement: { ...event, assignedBy: prepared.person }', after: 'movement: event', test: 'test/integration/valuableReviewFixes.ts', pattern: '^valuable completed and pending', failure: 'completed kit snapshot must preserve the verified responsible-account name' },
 { id: 'canonical-pending-responsible-person', file: 'src/service/unitStayOperations.ts', before: 'await enforceKitMovement(tx, history.unit, toProjectId, { ...event, assignedBy: person }, actor)', after: 'await enforceKitMovement(tx, history.unit, toProjectId, event, actor)', test: 'test/integration/valuableReviewFixes.ts', pattern: '^valuable completed and pending', failure: 'pending return snapshots must also preserve provider-verified responsible facts' },
 { id: 'removed-kit-evidence-discoverability', file: 'src/service/valuableOperations.ts', before: 'EXISTS (SELECT 1 FROM kit_checks k WHERE k.unit_id = u.id)', after: 'EXISTS (SELECT 1 FROM kit_checks k WHERE k.unit_id = u.id AND false)', test: 'test/integration/valuableEvidenceReview.ts', pattern: '^retained completed checks', failure: 'completed kit checks must remain discoverable after unmarking and removal' },
 { id: 'valuable-closeout-preserves-return', file: 'src/service/handoverEvidence.ts', before: 'const physicalReturn = await includesValuablePhysicalReturn(tx, input)', after: 'const physicalReturn = false', test: 'test/e2e/valuableCloseout.ts', pattern: '^native closeout preserves', failure: 'native closeout must preserve the real valuable return despite unavailable originals' },
 { id: 'ordinary-missing-original-refusal', file: 'src/service/handoverEvidence.ts', before: 'references.some((reference) => !verifiedReferences.verified.has(reference)) && !physicalReturn', after: 'references.some((reference) => !verifiedReferences.verified.has(reference)) && !physicalReturn && [...verifiedReferences.failures.values()].some((error) => !(error instanceof RequestError))', test: 'test/integration/valuableEvidenceReview.ts', pattern: '^ordinary closeout still refuses', failure: 'ordinary completion must refuse a real missing original' },
 { id: 'unavailable-evidence-incomplete', file: 'src/service/valuableOperations.ts', before: "if (prepared.unavailable.size) { check.missingFacts.push('Original photos unavailable: restore evidence for review'); check.complete = false }", after: "if (prepared.unavailable.size) { check.missingFacts.push('Original photos unavailable: restore evidence for review') }", test: 'test/integration/valuableEvidenceReview.ts', pattern: '^a fresh submitted return', failure: 'unavailable originals must remain explicitly incomplete' },
 { id: 'retired-original-preserves-return', file: 'src/service/kitChecks.ts', before: 'check.toProjectId === null || check.exception !== null', after: 'check.exception !== null', test: failures, pattern: '^physical return survives cleanup', failure: 'retired original keys must not discard a physical return' },
 { id: 'revoked-return-approval-refused', file: 'src/service/valuableOperations.ts', before: 'approveException = (await kitCapabilities(tx, prepared.verified, authority)).canReview', after: 'approveException = true', test: 'test/integration/valuableReturnAuthority.ts', pattern: '^physical return is recorded.*revoked approval$', failure: 'a revoked reviewer or empty reason cannot become an approved exception' },
 { id: 'unapproved-exception-preserves-return', file: 'src/service/valuableOperations.ts', before: 'if (input.toProjectId !== null) {\n          await requireKitReviewer', after: 'if (true) {\n          await requireKitReviewer', test: 'test/integration/valuableReturnAuthority.ts', pattern: '^physical return is recorded.*revoked approval$', failure: 'an unapproved exception request must not discard the physical return' },
 { id: 'nonempty-return-approval-reason', file: 'src/service/valuableOperations.ts', before: 'else if (input.check.exceptionReason && prepared.verified)', after: 'else if (prepared.verified)', test: 'test/integration/valuableReturnAuthority.ts', pattern: '^physical return is recorded.*empty reason approval$', failure: 'a revoked reviewer or empty reason cannot become an approved exception' },
 { id: 'stockholm-calendar-zone', file: 'src/service/unitStayOperations.ts', before: "timeZone: 'Europe/Stockholm'", after: "timeZone: 'UTC'", test: 'test/integration/unitStays.ts', pattern: '^ongoing equipment days', failure: 'Stockholm civil today must differ from UTC at the boundary' },
 { id: 'stockholm-independent-of-host', file: 'src/service/unitStayOperations.ts', before: "timeZone: 'Europe/Stockholm', ", after: '', test: 'test/integration/unitStays.ts', pattern: '^ongoing equipment days', environment: { TZ: 'Pacific/Honolulu' }, failure: 'Stockholm civil today must differ from UTC at the boundary' },
 { id: 'unknown-account-effect-reservation', file: 'src/service/kitAuthority.ts', before: 'if (error instanceof AccountActionNotApplied) await settle()', after: 'await settle()', test: 'test/integration/valuableAccountOutcome.ts', pattern: '^uncertain account reset', failure: 'uncertain account reset must retain the reservation against a new reviewer designation' },
 { id: 'persisted-authority-config-loss', file: 'src/service/kitAuthority.ts', before: "!!await tx.queryOne('SELECT subject FROM kit_authority_principals WHERE issuer = ? AND subject = ?', [verified.issuer, target])", after: 'false', test: 'test/integration/valuableAccountOutcome.ts', pattern: '^persisted kit authority', failure: 'persisted kit owner must not become ordinarily resettable when service configuration is missing' },
 { id: 'definitive-auth-rejection-retry', file: 'src/service/userManagement.ts', before: "throw new AccountActionNotApplied('Account provider rejected a missing account.', 503)", after: "throw new Error('Account provider rejected a missing account.')", test: 'test/integration/valuableAccountOutcome.ts', pattern: '^a qualified definitive Auth rejection', failure: 'known no-write rejection must not turn the retry into a reservation conflict' },
 { id: 'composed-original-ipc-auth', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = channel.startsWith('bill-original:') ? 'invalid' : await sessions.requireSession(event)", test: 'test/e2e/billOriginals.ts', pattern: '^native bill original denies', failure: 'original IPC requires trusted live session before file access' },
 { id: 'composed-context-ipc-auth', file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)', after: "const accessToken = channel.startsWith('bill-context:') ? 'invalid' : await sessions.requireSession(event)", test: 'test/e2e/billContext.ts', pattern: '^native historical', failure: 'rejected desktop context operations must stop before HTTP' }
]
type Group = { name: string; count: number; files: string[]; pattern?: string; environment?: NodeJS.ProcessEnv; retained?: string }
const groups: Group[] = [
 { name: 'retained-valuable-domain', count: 19, files: [authority, movement, boundaries, 'test/integration/valuableReturn.ts', failures, 'test/integration/valuableReviewFixes.ts', 'test/integration/valuableEvidenceReview.ts', 'test/integration/valuableReturnAuthority.ts'], retained: 'valuable-domain' },
 { name: 'retained-account-domain', count: 7, files: [accounts, 'test/integration/valuableAccountRace.ts'], retained: 'account-domain' },
 { name: 'retained-equipment-domain', count: 8, files: ['test/integration/unitStays.ts'], retained: 'equipment-domain' },
 { name: 'retained-original-domain', count: 9, files: ['test/integration/handoverEvidence.ts'], retained: 'original-domain' },
 { name: 'account-outcome-and-schema', count: 4, files: ['test/integration/valuableAccountOutcome.ts', schema] },
 { name: 'ordinary-original-real-io', count: 1, files: ['test/integration/valuableEvidenceReview.ts'], pattern: '^ordinary closeout still refuses' },
 { name: 'valuable-native', count: 3, files: [native, 'test/e2e/valuableKits.ts', 'test/e2e/valuableCloseout.ts'] },
 { name: 'equipment-cross-host-calendar', count: 1, files: ['test/integration/unitStays.ts'], pattern: '^ongoing equipment days', environment: { TZ: 'Pacific/Honolulu' } },
 { name: 'vehicle-cross-host-calendar', count: 1, files: ['test/integration/vehicleStays.ts'], pattern: '^ongoing Project Days', environment: { TZ: 'Pacific/Honolulu' } },
 { name: 'affected-original-native', count: 1, files: ['test/e2e/handoverEvidence.ts'] },
 { name: 'affected-settings', count: 1, files: ['test/e2e/userService.ts'], pattern: '^native Settings account lifecycle' },
 { name: 'public-linux-package', count: 1, files: ['test/e2e/publicPackage.ts'] },
 { name: 'ordered-upgrades', count: 4, files: ['test/integration/postgresUpgrades.ts'] },
 { name: 'ordered-upgrade-native', count: 1, files: ['test/e2e/postgresUpgrades.ts'] },
 { name: 'migration12-specific', count: 1, files: ['test/integration/valuableUpgrade.ts'] },
 { name: 'earlier-private-migrations', count: 3, files: ['test/integration/maintenance.ts', 'test/integration/billOriginals.ts', 'test/integration/billContextMigration.ts'], pattern: '^(migration9|migration10|bill context migration)' },
 { name: 'composed-original-context-http', count: 2, files: ['test/integration/billOriginalRecovery.ts', 'test/integration/billContextOriginal.ts'] },
 { name: 'composed-original-native', count: 2, files: ['test/e2e/billOriginals.ts'], pattern: '^(native bill original supports optional Browse PDF|native bill original denies)' },
 { name: 'composed-context-native', count: 1, files: ['test/e2e/billContext.ts'], pattern: '^native historical' },
 { name: 'composed-context-refresh-native', count: 2, files: ['test/e2e/billContextProjectRefresh.ts'] }
]
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const directory = resolve(process.env.DIGINEXT_KIT_REPORT_DIRECTORY ?? 'output/testing/ticket21/qualification-ordered')
const phase = process.env.DIGINEXT_KIT_PHASE ?? 'baseline'
assert.ok(['baseline', 'resume', 'mutate'].includes(phase))
assert.equal(process.env.DIGINEXT_TEST_CONFIG, '/home/shehanp12/Projects/test/diginext/.env.test.local')
assert.deepEqual(migrations.map(m => m.version), [1,2,3,4,5,6,7,8,9,10,11,12], 'final composition requires checked ordered1–11 and actual12')
const identity = sourceIdentity()
const retainedPath = resolve('output/testing/ticket21/ordered-domain-reuse.json')
const retainedBytes = readFileSync(retainedPath)
const retained = JSON.parse(retainedBytes.toString()) as { groups: Record<string, { logPath: string; leasePath: string; inputMap: string; sourceIdentity: string; logSha256: string; leaseSha256: string; mapSha256: string; qualifiedTitles: string[]; count: number; targetAndTestPins: Record<string, string>; scope: string; freshBoundaryGroups: string[] }> }
if (phase === 'baseline') {
 mkdirSync(directory)
 writeFileSync(join(directory, 'input-map.json'), JSON.stringify(identity, null, 2))
}
const frozenMap = JSON.parse(readFileSync(join(directory, 'input-map.json'), 'utf8'))
assert.deepEqual(identity.inputs, frozenMap.inputs, 'frozen composition inputs must remain exact')
const apply = (source: string, plan: Mutant) => {
 for (const change of [plan, ...(plan.extra ?? [])]) { assert.equal(source.split(change.before).length, 2, `unique mutation anchor ${plan.id}`); source = source.replace(change.before, change.after) }
 return source
}
for (const plan of plans) apply(readFileSync(plan.file, 'utf8'), plan)
const temporary = mkdtempSync(join(tmpdir(), 'diginext21-qualification-'))
const workspace = join(temporary, 'source')
const environment = { DIGINEXT_TEST_CONFIG: '/home/shehanp12/Projects/test/diginext/.env.test.local', DIGINEXT_TEST_FIXTURE_DIRECTORY: join(directory, 'fixtures'), TZ: 'Europe/Stockholm', PATH: '/home/shehanp12/.cache/diginext-test-tools/usr/bin:' + process.env.PATH }
mkdirSync(environment.DIGINEXT_TEST_FIXTURE_DIRECTORY, { recursive: true })
const run = (name: string, files: string[], pattern?: string, overrides?: NodeJS.ProcessEnv) => runHeavyChild({ cwd: workspace, directory, name, timeout: 900_000, environment: { ...environment, ...overrides, ...(name === 'public-linux-package' ? { DIGINEXT_PUBLIC_PACKAGE_ARTIFACT_DIRECTORY: join(directory, 'accepted-package') } : {}) },
 args: ['-e', `const cp=require('node:child_process');const r=cp.spawnSync('xvfb-run',['-a',process.execPath,...JSON.parse(process.argv[1])],{stdio:'inherit',env:{...process.env,DISPLAY:'',WAYLAND_DISPLAY:''}});process.exitCode=r.status??1`, JSON.stringify(['--import', 'tsx', '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...files])] })
const passedNames = (output: string) => [...output.matchAll(/^✔ (.+?) \([\d.]+ms\)$/gm)].map(m => m[1])
const freshNames = (output: string, group: Group) => {
 assert.ok(new RegExp(`tests ${group.count}\\b`).test(output), `exact selected count for ${group.name}`)
 assert.equal(/(?:skipped|cancelled) [1-9]/.test(output), false)
 const names = passedNames(output); assert.equal(names.length, group.count, `all selected cases passed for ${group.name}`)
 return names
}
try {
 copyMutationWorkspace(workspace, identity.inputs)
 const baselinePath = join(directory, 'baseline.json')
 if (phase === 'baseline' || phase === 'resume') {
  const previous = phase === 'resume' ? JSON.parse(readFileSync(baselinePath, 'utf8')) as { identity: string; groups: any[] } : undefined
  if (previous) assert.equal(previous.identity, identity.inputTreeSha256)
  const report = { identity: identity.inputTreeSha256, checkedComposition: 'bf7b6ad347b4611553ee69e8577462ae8bfbe743', migrationOrder: migrations.map(m => m.version), retainedManifest: { path: retainedPath, sha256: hash(retainedBytes) }, scope: 'Ordered1–12 composition:29 fresh cases plus43 retained exact target/test domain cases; not a whole-application score', groups: [] as any[], complete: false }
  for (const group of groups) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   assert.equal(hash(readFileSync(retainedPath)), report.retainedManifest.sha256)
   if (group.retained) {
    const proof = retained.groups[group.retained]
    assert.equal(proof.count, group.count)
    assert.equal(hash(readFileSync(proof.logPath)), proof.logSha256); assert.equal(hash(readFileSync(proof.leasePath)), proof.leaseSha256); assert.equal(hash(readFileSync(proof.inputMap)), proof.mapSha256)
    const lease = JSON.parse(readFileSync(proof.leasePath, 'utf8')); assert.equal(lease.status, 0); assert.equal(lease.cleanupVerified, true)
    const output = readFileSync(proof.logPath, 'utf8')
    for (const title of proof.qualifiedTitles) assert.ok(passedNames(output).includes(title), `retained actual passing title for ${group.name}`)
    for (const [file, sha] of Object.entries(proof.targetAndTestPins)) assert.equal(identity.inputs[file], sha, `retained target/test ${file}`)
    report.groups.push({ ...group, status: 0, execution: 'retained-domain', sourceIdentity: proof.sourceIdentity, qualifiedTitles: proof.qualifiedTitles, proof, lease })
    console.log(`RETAINED ${group.name}: ${group.count}`)
   } else {
    const prior = previous?.groups.find(g => g.name === group.name && g.execution === 'fresh-composition' && g.status === 0)
    if (prior) {
     assert.equal(hash(readFileSync(join(directory, group.name + '.log'))), prior.logSha256)
     freshNames(readFileSync(join(directory, group.name + '.log'), 'utf8'), group)
     assert.equal(prior.lease.cleanupVerified, true)
     report.groups.push({ ...prior, recoveredCompletedChild: true }); console.log(`PRESERVED FRESH ${group.name}: ${group.count}`)
    } else {
     const child = run(group.name, group.files, group.pattern, group.environment)
     const entry = { ...group, status: child.result.status, execution: 'fresh-composition', sourceIdentity: identity.inputTreeSha256, lease: child.lease, logSha256: hash(child.output), qualifiedTitles: [] as string[] }
     report.groups.push(entry); writeFileSync(baselinePath, JSON.stringify(report, null, 2))
     assert.equal(child.result.status, 0, `baseline ${group.name} must pass`)
     entry.qualifiedTitles = freshNames(child.output, group)
     console.log(`GREEN ${group.name}: ${group.count}`)
    }
   }
   writeFileSync(baselinePath, JSON.stringify(report, null, 2))
  }
  assert.equal(report.groups.filter(g => g.execution === 'fresh-composition').reduce((n,g) => n+g.count,0),29)
  assert.equal(report.groups.filter(g => g.execution === 'retained-domain').reduce((n,g) => n+g.count,0),43)
  report.complete = true; writeFileSync(baselinePath, JSON.stringify(report, null, 2))
 } else {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  assert.equal(baseline.complete, true); assert.equal(baseline.identity, identity.inputTreeSha256)
  const report = { identity: identity.inputTreeSha256, scope: '48 Ticket21 critical rules plus2 fresh composed original/context IPC guards; prior root domain scores not added', mutations: [] as any[], complete: false }
  assert.equal(existsSync(join(directory, 'mutations.json')),false,'mutation attempts are immutable; use a new explicitly recorded attempt for repairs')
  for (const plan of plans) {
   assert.deepEqual(sourceIdentity().inputs, identity.inputs)
   assert.ok(baseline.groups.some((g: any) => g.files.includes(plan.test) && g.qualifiedTitles.some((title: string) => new RegExp(plan.pattern).test(title))), `unmodified positive evidence required for ${plan.id}`)
   const path = join(workspace, plan.file), original = readFileSync(path, 'utf8')
   writeFileSync(path, apply(original, plan))
   try {
    const child = run(plan.id, [plan.test], plan.pattern, plan.environment)
    const executed = /tests 1\b/.test(child.output) && !/(?:skipped|cancelled) [1-9]/.test(child.output)
    const outcome = child.result.status === 124 ? 'timed-out' : executed ? classifyMutation(child.result, plan.failure) : 'uncovered'
    report.mutations.push({ ...plan, outcome, executed, originalSha256: hash(original), transformedSha256: hash(readFileSync(path)), logSha256: hash(child.output), lease: child.lease })
    writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2)); console.log(`${outcome}: ${plan.id}`)
   } finally { writeFileSync(path, original) }
  }
  report.complete = true; writeFileSync(join(directory, 'mutations.json'), JSON.stringify(report, null, 2))
  assert.equal(report.mutations.length,50)
  assert.equal(report.mutations.every(m => m.outcome === 'killed'),true,'every critical mutant requires its intended assertion, not infrastructure or a timeout')
 }
 assert.deepEqual(sourceIdentity().inputs, identity.inputs)
} finally { rmSync(temporary, { recursive: true, force: true }) }
