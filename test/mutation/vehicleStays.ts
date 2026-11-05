import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { classifyMutation } from '../support/mutationResult'

const values = loadTestEnvironment() // Guard before any fixture setup.
const identity = sourceIdentity()
const root = process.cwd()
const output = resolve(process.env.DIGINEXT_VEHICLE_STAY_EVIDENCE ?? 'output/testing/ticket15', 'mutations')
mkdirSync(output, { recursive: true })
const lock = process.env.DIGINEXT_TEST_HEAVY_LOCK
if (!lock) throw new Error('Set DIGINEXT_TEST_HEAVY_LOCK to the shared lane lease. Each test child locks separately.')
const service = 'src/service/vehicleStayOperations.ts'
const http = 'test/integration/vehicleStays.ts'
const native = 'test/e2e/vehicleStays.ts'
type Mutation = { id: string; file?: string; scope?: 'saveMove' | 'saveCorrection'; before: string; after: string; pattern: string; failure: string; native?: boolean }
const arithmetic = 'vehicle transfer return'
const safety = 'movement requests enforce'
const corrections = 'conflicting backdate saves'
const mutations: Mutation[] = [
  { id: 'inclusive-days', before: '/ 86_400_000', after: '/ 86_400_000 + 1', pattern: arithmetic, failure: 'Monday Tuesday is one day and same-day is zero' },
  { id: 'reversed-days', before: '/ 86_400_000', after: '/ -86_400_000', pattern: arithmetic, failure: 'Monday Tuesday is one day and same-day is zero' },
  { id: 'same-day-minimum-one', before: '/ 86_400_000', after: '/ 86_400_000 || 1', pattern: arithmetic, failure: 'Monday Tuesday is one day and same-day is zero' },
  { id: 'utc-today', before: "timeZone: 'Europe/Stockholm'", after: "timeZone: 'UTC'", pattern: 'ongoing Project Days', failure: 'today must use Stockholm civil date' },
  { id: 'ongoing-ends-on-arrival', before: 'movements[index + 1]?.eventDate ?? civilToday', after: 'movements[index + 1]?.eventDate ?? arrival.eventDate!', pattern: 'ongoing Project Days', failure: 'ongoing stay must count to Stockholm today' },
  { id: 'decimal-reading-rounded', before: 'odometerKm: input.odometerKm,', after: 'odometerKm: String(Number(input.odometerKm)),', pattern: arithmetic, failure: 'displayed km must preserve original decimal text' },
  { id: 'lower-reading-reason-bypassed', scope: 'saveMove', before: '&& !input.reason)', after: '&& false)', pattern: safety, failure: 'even a tiny lower reading must require a reason' },
  { id: 'imprecise-lower-comparison', before: "return BigInt(ai + af.padEnd(precision, '0')) < BigInt(bi + bf.padEnd(precision, '0'))", after: 'return Number(a) < Number(b)', pattern: safety, failure: 'even a tiny lower reading must require a reason' },
  { id: 'vehicle-lock-bypassed', scope: 'saveMove', before: 'WHERE id = ? FOR UPDATE', after: 'WHERE id = ?', pattern: safety, failure: 'concurrent source moves must have exactly one winner' },
  { id: 'stale-revision-bypassed', scope: 'saveMove', before: 'input.expectedRevision !== history.revision || ', after: '', pattern: safety, failure: 'stale revision must fail even when source still matches' },
  { id: 'stale-source-bypassed', scope: 'saveMove', before: ' || input.fromProjectId !== history.currentProjectId', after: '', pattern: safety, failure: 'stale source must fail even with current revision' },
  { id: 'idempotency-bypassed', scope: 'saveMove', before: 'if (prior) {', after: 'if (false) {', pattern: safety, failure: 'exact retry must succeed even after the vehicle revision changes' },
  { id: 'reused-request-payload-accepted', scope: 'saveMove', before: 'if (!isDeepStrictEqual(prior.request_payload, input))', after: 'if (false)', pattern: safety, failure: 'request ID reuse with changed details must fail' },
  { id: 'movement-transaction-bypassed', scope: 'saveMove', before: 'return db.transaction(async (tx) => {', after: 'return ({ transaction: async (fn: (tx: DatabaseAdapter) => Promise<VehicleHistory>) => fn(db) }).transaction(async (tx) => {', pattern: safety, failure: 'failed persistence must leave no partial movement' },
  { id: 'overlap-accepted-with-reason', scope: 'saveMove', before: "if (last && last.eventDate !== null &&", after: "if (!input.reason && last && last.eventDate !== null &&", pattern: corrections, failure: 'conflicting move must fail before correction despite typed reason' },
  { id: 'duplicate-event-order-accepted', scope: 'saveMove', before: 'input.eventOrder <= last.eventOrder', after: 'input.eventOrder < last.eventOrder', pattern: arithmetic, failure: 'duplicate same-day event order must be rejected' },
  { id: 'unknown-days-become-zero', before: 'days: arrival.eventDate === null ? null :', after: 'days: arrival.eventDate === null ? 0 :', pattern: 'legacy unknown', failure: 'unknown stay days must remain unknown' },
  { id: 'incomplete-totals-hidden', before: 'total.incomplete = true', after: 'total.incomplete = false', pattern: 'legacy unknown', failure: 'unknown stays must label known-day totals incomplete' },
  { id: 'correction-original-rewritten', before: 'projectName(currentProjectId), originalMovements, corrections, movements', after: 'projectName(currentProjectId), originalMovements: movements, corrections, movements', pattern: arithmetic, failure: 'correction must retain the original event' },
  { id: 'correction-chain-check-bypassed', before: 'validateTimeline(changed, history.today)', after: 'void changed', pattern: corrections, failure: 'correction must reject broken chronological source chain' },
  { id: 'correction-idempotency-bypassed', scope: 'saveCorrection', before: 'if (prior) {', after: 'if (false) {', pattern: corrections, failure: 'exact correction retry must succeed after revision changes' },
  { id: 'correction-transaction-bypassed', scope: 'saveCorrection', before: 'return db.transaction(async (tx) => {', after: 'return ({ transaction: async (fn: (tx: DatabaseAdapter) => Promise<VehicleHistory>) => fn(db) }).transaction(async (tx) => {', pattern: corrections, failure: 'failed correction must leave no partial audit record' },
  { id: 'account-snapshot-trusts-client', before: 'name: user.email', after: 'name: person.name', pattern: 'Assigned By account', failure: 'account snapshot must come from the trusted provider' },
  { id: 'service-identity-bypassed', file: 'src/service/server.ts', before: 'if (!entryActor)', after: 'if (false)', pattern: safety, failure: 'all vehicle stay operations must reject unverified identity' },
  ...(['history', 'by-project', 'move', 'correct'] as const).map((operation) => ({
    id: `native-${operation}-session-bypassed`, file: 'src/main/ipc/dataHandlers.ts', before: 'const accessToken = await sessions.requireSession(event)',
    after: `const accessToken = channel === 'vehicles:${operation}' ? '' : await sessions.requireSession(event)`, native: true, pattern: 'native account transfer', failure: 'each stay IPC operation must require trusted desktop session'
  })),
  { id: 'project-corrected-destination-missing', before: 'OR EXISTS (SELECT 1 FROM vehicle_movement_corrections linked WHERE linked.vehicle_id = v.id', after: 'OR false AND EXISTS (SELECT 1 FROM vehicle_movement_corrections linked WHERE linked.vehicle_id = v.id', pattern: 'project vehicle view completes', failure: 'project view must include destinations introduced by audited corrections' },
  { id: 'native-stale-refresh-overwrites-save', file: 'src/renderer/src/components/VehicleStays.tsx', before: 'if (version !== generation.current) return', after: 'if (false) return', native: true, pattern: 'native delayed history', failure: 'late refresh must not replace confirmed current project' },
  { id: 'native-failed-move-hidden', file: 'src/renderer/src/components/VehicleStays.tsx', before: 'catch (e) { if (version === generation.current) setError(operationErrorMessage(e)) }\n    finally', after: 'catch { setForm(null) }\n    finally', native: true, pattern: 'native account transfer', failure: 'failed move must stay visibly unsuccessful' }
]
function run(pattern?: string, file?: string) {
  // No process timeout around flock: the selected test timeout begins after lease acquisition.
  return spawnSync('flock', ['-x', lock!, 'timeout', '600s', ...(file === native ? ['xvfb-run', '-a'] : []), process.execPath,
    '--import', require.resolve('tsx'), '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
    ...(file ? [file] : [http, native])], { cwd: process.cwd(), env: { ...process.env, TZ: 'Pacific/Honolulu',
      DIGINEXT_TEST_FIXTURE_DIRECTORY: resolve(root, 'output/testing/ticket15/fixtures') }, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
}
function redact(value: string) { for (const secret of Object.values(values).filter((v) => v.length > 15)) value = value.replaceAll(secret, '[redacted]'); return value }
const results: unknown[] = []
const report = (completed: boolean) => writeFileSync(join(output, 'report.json'), JSON.stringify({ identity, baseline: process.env.DIGINEXT_MUTATION_SKIP_BASELINE ? 'skipped-explicitly' : 'passed', completed, command: 'npm run test:mutation:vehicle-stays', results }, null, 2))
if (!process.env.DIGINEXT_MUTATION_SKIP_BASELINE) {
  // Baseline native needs its own display too.
  for (const file of [http, native]) {
    const baseline = run(undefined, file)
    writeFileSync(join(output, `baseline-${file === http ? 'http' : 'native'}.log`), redact(`${baseline.stdout}${baseline.stderr}`))
    if (baseline.status !== 0) throw new Error('Unmodified vehicle-stay baseline failed; see scoped baseline log.')
  }
}
const selectedIds = process.env.DIGINEXT_MUTATION_SELECT?.split(',')
if (selectedIds && (new Set(selectedIds).size !== selectedIds.length || selectedIds.some((id) => !mutations.some((m) => m.id === id)))) throw new Error('Unknown or repeated vehicle-stay mutation selection.')
for (const mutation of mutations.filter((m) => !selectedIds || selectedIds.includes(m.id))) {
  const directory = mkdtempSync(join(tmpdir(), 'diginext-stay-mutant-'))
  const workspace = join(directory, 'source')
  try {
    copyMutationWorkspace(workspace, identity.inputs)
    const path = join(workspace, mutation.file ?? service)
    const original = readFileSync(path, 'utf8')
    let start = 0, end = original.length
    if (mutation.scope) {
      start = original.indexOf(`async function ${mutation.scope}(`)
      end = original.indexOf(mutation.scope === 'saveMove' ? '\nfunction compareEvents' : '\nasync function responsiblePerson', start)
      if (start < 0 || end < 0) throw new Error('Mutation scope did not resolve.')
    }
    const section = original.slice(start, end)
    if (section.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must match exactly once: ${mutation.id}`)
    const changed = original.slice(0, start) + section.replace(mutation.before, mutation.after) + original.slice(end)
    writeFileSync(path, changed)
    process.chdir(workspace)
    const child = run(mutation.pattern, mutation.native ? native : http)
    process.chdir(root)
    const outcome = child.status === 124 ? 'timed-out' : classifyMutation(child, mutation.failure)
    const log = join(output, `${mutation.id}.log`)
    writeFileSync(log, redact(`${child.stdout}${child.stderr}`))
    results.push({ ...mutation, outcome, originalSha256: createHash('sha256').update(original).digest('hex'), mutatedSha256: createHash('sha256').update(changed).digest('hex'), exitCode: child.status, signal: child.signal, log })
    report(false)
    console.log(`${mutation.id}: ${outcome}`)
  } finally { process.chdir(root); rmSync(directory, { recursive: true, force: true }) }
}
report(true)
if (results.some((r) => (r as { outcome: string }).outcome !== 'killed')) process.exitCode = 1
