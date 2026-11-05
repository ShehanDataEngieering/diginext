import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { classifyMutation } from '../support/mutationResult'

// Guard the selected target before constructing any DB/Auth fixture or child.
loadTestEnvironment()
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Vehicle mutations include native Electron; use an isolated X server, for example xvfb-run -a.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const httpTest = 'test/integration/vehicleService.ts'
const nativeTest = 'test/e2e/vehicles.ts'
const repository = 'src/main/db/repositories/vehicles.ts'
const operations = 'src/service/vehicleOperations.ts'
const page = 'src/renderer/src/pages/VehiclesPage.tsx'

type Mutation = { id: string; file: string; testFile: string; pattern: string; before: string; after: string; failure: string }
const mutations: Mutation[] = [
  ...(['list', 'create', 'get'] as const).map((operation) => ({
    id: `vehicle-${operation}-main-session-bypassed`, file: 'src/main/ipc/dataHandlers.ts', testFile: nativeTest,
    pattern: 'vehicle operations deny before sign-in', before: 'const accessToken = await sessions.requireSession(event)',
    after: `const accessToken = channel === 'vehicles:${operation}' ? '' : await sessions.requireSession(event)`,
    failure: `vehicle ${operation} must reject at the main session boundary`
  })),
  { id: 'vehicle-expired-session-accepted', file: 'src/main/auth/verifySession.ts', testFile: nativeTest,
    pattern: 'vehicle operations deny an expired', before: 'expiresAt = claims.exp * 1000', after: 'expiresAt = Number.POSITIVE_INFINITY',
    failure: 'vehicle list must reject at the main session boundary' },
  { id: 'vehicle-service-identity-bypassed', file: 'src/service/server.ts', testFile: httpTest,
    pattern: 'vehicle service rejects unverified', before: 'if (!(await verifySession(token, options.auth)))', after: 'if (false)',
    failure: 'vehicle operations must reject unverified callers at the service boundary' },
  { id: 'vehicle-service-trusts-any-bearer', file: 'src/service/server.ts', testFile: httpTest,
    pattern: 'vehicle service rejects unverified', before: 'if (!(await verifySession(token, options.auth)))', after: 'if (!token)',
    failure: 'vehicle operations must reject unverified callers at the service boundary' },
  { id: 'vehicle-lookup-ignores-requested-id', file: repository, testFile: httpTest,
    pattern: 'preserves registration type and owner', before: 'FROM vehicles WHERE id = ?', after: 'FROM vehicles WHERE id <> ?',
    failure: 'vehicle lookup must return the requested saved record' },
  { id: 'vehicle-owner-and-type-swapped', file: repository, testFile: httpTest,
    pattern: 'preserves registration type and owner', before: '[input.registrationNumber, input.vehicleType, input.owner]',
    after: '[input.registrationNumber, input.owner, input.vehicleType]',
    failure: 'saved vehicle fields must preserve their original text after trimming surrounding space' },
  { id: 'vehicle-create-reports-unpersisted-record', file: repository, testFile: httpTest,
    pattern: 'preserves registration type and owner',
    before: 'INSERT INTO vehicles (registration_number, vehicle_type, owner)\n    VALUES (?, ?, ?) RETURNING id, registration_number, vehicle_type, owner',
    after: 'SELECT 2147483647 AS id, ?::text AS registration_number, ?::text AS vehicle_type, ?::text AS owner',
    failure: 'vehicle lookup must return the requested saved record' },
  { id: 'vehicle-blank-owner-accepted', file: operations, testFile: httpTest,
    pattern: 'preserves registration type and owner', before: "|| !body.owner.trim()", after: '',
    failure: 'vehicle creation must require registration type and owner' },
  { id: 'vehicle-field-trimming-removed', file: operations, testFile: httpTest,
    pattern: 'preserves registration type and owner',
    before: 'registrationNumber: body.registrationNumber.trim(), vehicleType: body.vehicleType.trim(), owner: body.owner.trim()',
    after: 'registrationNumber: body.registrationNumber, vehicleType: body.vehicleType, owner: body.owner',
    failure: 'saved vehicle fields must preserve their original text after trimming surrounding space' },
  { id: 'vehicle-missing-detail-becomes-success', file: operations, testFile: httpTest,
    pattern: 'preserves registration type and owner',
    before: "if (!saved) throw new RequestError('Vehicle not found. Return to Vehicles and try again.', 404)",
    after: 'if (!saved) return null',
    failure: 'missing vehicles must not return another record or a successful empty detail' },
  { id: 'vehicle-failed-save-has-success-status', file: 'src/service/server.ts', testFile: httpTest,
    pattern: 'reports a real failed save', before: 'response.writeHead(503)', after: 'response.writeHead(201)',
    failure: 'failed vehicle persistence must remain an unsuccessful request' },
  { id: 'vehicle-read-error-has-success-status', file: 'src/service/server.ts', testFile: httpTest,
    pattern: 'exposes read failures', before: 'response.writeHead(503)', after: 'response.writeHead(200)',
    failure: 'failed vehicle reads must remain unsuccessful HTTP requests' },
  { id: 'vehicle-ui-selects-other-record', file: page, testFile: nativeTest,
    pattern: 'register saves and selects', before: 'onClick={() => setSelectedId(vehicle.id)}',
    after: 'onClick={() => setSelectedId(vehicles[vehicles.length - 1].id)}',
    failure: 'selecting a vehicle must open that saved vehicle' },
  { id: 'vehicle-ui-hides-failed-save', file: page, testFile: nativeTest,
    pattern: 'vehicle failed save retains', before: '} catch (error) { setSaveError(operationErrorMessage(error)) }',
    after: '} catch { setOpen(false) }',
    failure: 'a rejected vehicle save must show an actionable error' },
  { id: 'vehicle-ui-discards-failed-form', file: page, testFile: nativeTest,
    pattern: 'vehicle failed save retains', before: '} catch (error) { setSaveError(operationErrorMessage(error)) }',
    after: '} catch (error) { setForm(emptyInput); setSaveError(operationErrorMessage(error)) }',
    failure: 'a rejected vehicle save must retain the entered registration' },
  { id: 'vehicle-ui-hides-list-error', file: page, testFile: nativeTest,
    pattern: 'vehicle list read error', before: '{loadError ? <div', after: '{false ? <div',
    failure: 'a vehicle list failure must show an actionable error' },
  { id: 'vehicle-ui-list-retry-does-nothing', file: page, testFile: nativeTest,
    pattern: 'vehicle list read error',
    before: 'onClick={() => setAttempt((value) => value + 1)}>Retry vehicles',
    after: 'onClick={() => setAttempt((value) => value)}>Retry vehicles',
    failure: 'retry must recover the saved vehicle list' },
  { id: 'vehicle-ui-detail-retry-does-nothing', file: page, testFile: nativeTest,
    pattern: 'vehicle detail read error',
    before: 'onClick={() => setAttempt((value) => value + 1)}>Retry vehicle<',
    after: 'onClick={() => setAttempt((value) => value)}>Retry vehicle<',
    failure: 'detail retry must recover the selected vehicle' }
]

function run(cwd: string, mutation?: Mutation) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1',
    ...(mutation ? [`--test-name-pattern=${mutation.pattern}`, mutation.testFile] : [httpTest, nativeTest])], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: mutation ? 'pipe' : 'inherit', encoding: 'utf8', timeout: mutation ? 240_000 : 1_800_000,
    maxBuffer: 3 * 1024 * 1024
  })
}

const output = resolve('output/testing/vehicle-mutation-report.json')
const outcomes: { id: string; file: string; outcome: string; testSelection: string; failureCriterion: string;
  originalSha256: string; mutatedSha256: string; exitCode: number | null; signal: string | null }[] = []
let baseline = 'not-run'
let completed = false
const report = () => {
  mkdirSync(resolve('output/testing'), { recursive: true })
  writeFileSync(output, JSON.stringify({ command: 'npm run test:mutation:vehicles', testedInputs,
    createdAt: new Date().toISOString(), baseline, completed,
    scope: `${mutations.length} hand-seeded vehicle IPC/session, service identity, persistence, selected record, required fields, failed-save and read-retry regressions`,
    tests: [httpTest, nativeTest], planned: mutations.map(({ id, file, testFile, pattern, failure }) => ({ id, file, testSelection: `${testFile} / ${pattern}`, failureCriterion: failure })),
    outcomes, totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) =>
      [category, category === 'uncovered' ? mutations.length - outcomes.length : outcomes.filter((result) => result.outcome === category).length])),
    limitations: 'Explicit critical-rule scope only, through actual native Electron/preload/IPC, independently authenticated HTTP and owned disposable PostgreSQL/Auth. No application actions are stubbed. Does not qualify future vehicle stays, costs, deadlines, mobile/devices, hosted rollout, a production grant audit or a whole-app score. Anchors and input hashes must match exactly; no automatic exclusions.'
  }, null, 2) + '\n')
}

const directory = mkdtempSync(join(tmpdir(), 'diginext-vehicle-mutations-'))
try {
  // Detect obsolete anchors before allocating live fixtures for the baseline.
  for (const mutation of mutations) {
    const source = readFileSync(resolve(mutation.file), 'utf8')
    if (source.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
  }
  console.log('Checking real vehicle HTTP and native Electron baseline before mutations.')
  const result = run(root)
  if (result.status !== 0 || result.error) {
    baseline = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timed-out' : 'failed'
    throw new Error('Unmodified vehicle checks must pass before mutation testing.')
  }
  baseline = 'passed'
  report()
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    try {
      copyMutationWorkspace(workspace, testedInputs.inputs)
      const original = readFileSync(join(workspace, mutation.file), 'utf8')
      if (original.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
      const mutated = original.replace(mutation.before, mutation.after)
      writeFileSync(join(workspace, mutation.file), mutated)
      const result = run(workspace, mutation)
      const outcome = classifyMutation(result, mutation.failure)
      outcomes.push({ id: mutation.id, file: mutation.file, outcome, testSelection: `${mutation.testFile} / ${mutation.pattern}`,
        failureCriterion: mutation.failure, originalSha256: createHash('sha256').update(original).digest('hex'),
        mutatedSha256: createHash('sha256').update(mutated).digest('hex'), exitCode: result.status, signal: result.signal })
      console.log(`${outcome}: ${mutation.id}`)
      report()
    } finally { rmSync(workspace, { recursive: true, force: true }) }
  }
  completed = true
} finally {
  rmSync(directory, { recursive: true, force: true })
  report()
}
if (!completed || baseline !== 'passed' || outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
