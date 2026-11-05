import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

loadTestEnvironment()
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Service mutations include native Electron; run inside an isolated X server.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-service-mutations-'))
const server = 'src/service/server.ts'
const client = 'src/main/service/inventoryClient.ts'
const page = 'src/renderer/src/pages/DashboardPage.tsx'
const httpTest = 'test/integration/dashboardService.ts'
const nativeTest = 'test/e2e/dashboardService.ts'
const startupTest = 'test/integration/serviceStartup.ts'
const environmentTest = 'test/integration/environmentSelection.ts'
const empty = 'return { projects: [], rows: [] }'
const mutations = [
  { id: 'service-authentication-bypassed', file: server, test: httpTest, pattern: 'require a verified staff identity',
    before: 'if (!(await verifySession(token, options.auth)))', after: 'if (false)', failure: 'an anonymous caller must be rejected by the service itself' },
  { id: 'service-trusts-any-bearer-token', file: server, test: httpTest, pattern: 'verifies real sessions',
    before: 'if (!(await verifySession(token, options.auth)))', after: 'if (!token)', failure: 'caller identity claims must be verified by the real Auth provider' },
  { id: 'service-query-error-has-success-status', file: server, test: httpTest, pattern: 'verifies real sessions',
    before: 'response.writeHead(503)', after: 'response.writeHead(200)', failure: 'a service query failure must return an unsuccessful HTTP status' },
  { id: 'failed-http-response-becomes-empty-inventory', file: client, test: nativeTest, pattern: 'failed service read',
    before: 'if (!response.ok) throw new Error(UNAVAILABLE)', after: `if (!response.ok) ${empty}`, failure: 'a failed service response must not become a successful empty dashboard' },
  { id: 'unreachable-service-becomes-empty-inventory', file: client, test: nativeTest, pattern: 'stopped service',
    before: '} catch { throw new Error(UNAVAILABLE) }\n  if (response.status', after: `} catch { ${empty} }\n  if (response.status`, failure: 'an unreachable service must not become successful empty inventory' },
  { id: 'service-identity-rejection-becomes-success', file: client, test: nativeTest, pattern: 'explains identity rejection',
    before: "throw new Error('Your session was rejected by the inventory service. Sign out and sign in again.')", after: empty, failure: 'service identity rejection must give sign-in guidance' },
  { id: 'invalid-service-data-is-accepted', file: client, test: nativeTest, pattern: 'invalid dashboard data',
    before: "if (!isDashboard(dashboard)) throw new Error('Inventory service returned an invalid dashboard. Try again or contact support.')",
    after: 'if (!isDashboard(dashboard)) return dashboard as DashboardRollup', failure: 'invalid service data must be rejected before reporting dashboard success' },
  { id: 'disposable-desktop-sends-session-to-remote-service', file: client, test: nativeTest, pattern: 'off-loopback',
    before: "(process.env.DIGINEXT_ENV === 'test' && !loopback)", after: 'false', failure: 'a disposable desktop must reject unsafe service configuration' },
  { id: 'service-startup-skips-disposable-target-guard', file: 'src/service/index.ts', test: startupTest, pattern: 'refuses unselected or unsafe',
    before: 'const values = readDisposableEnvironment(process.env.DIGINEXT_TEST_CONFIG)', after: 'const values = process.env', failure: 'service target guard must run before any network operation' },
  { id: 'initial-service-failure-is-hidden-by-loading', file: page, test: nativeTest, pattern: 'failed service read',
    before: 'return error ? (', after: 'return false ? (', failure: 'a service failure must show an actionable error instead of loading forever' },
  { id: 'successful-retry-keeps-old-service-error', file: page, test: nativeTest, pattern: 'failed service read',
    before: 'setUnits(unitRows)\n      setError(null)', after: 'setUnits(unitRows)', failure: 'successful retry must clear the previous service error' },
  { id: 'selected-mode-inherits-production-service-origin', file: 'src/main/config/environment.ts', test: environmentTest, pattern: 'selected service settings',
    before: "environment.DIGINEXT_SERVICE_URL = values.DIGINEXT_SERVICE_URL ?? (options.mode === 'development' ? 'http://127.0.0.1:3210' : '')",
    after: '// Inherited service origin is left in place', failure: 'a selected environment must not inherit an unrelated production service origin' }
]

function run(cwd: string, testFile?: string, pattern?: string) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1',
    ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...(testFile ? [testFile] : [httpTest, startupTest, nativeTest, environmentTest])], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: pattern ? 'pipe' : 'inherit', encoding: 'utf8', timeout: pattern ? 240_000 : 900_000, maxBuffer: 3 * 1024 * 1024
  })
}
const outcomes: { id: string; file: string; outcome: string; testSelection: string; failureCriterion: string; mutatedSha256: string }[] = []
try {
  console.log('Checking direct HTTP, built startup and native service journeys before mutations.')
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified service checks must pass before mutation testing.')
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    mkdirSync(workspace)
    for (const path of ['src', 'test', 'scripts', 'package.json', 'package-lock.json', 'electron.vite.config.ts', 'service.vite.config.ts', 'electron-builder.yml', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(workspace, path), { recursive: true })
    symlinkSync(resolve('node_modules'), join(workspace, 'node_modules'), 'junction')
    const source = readFileSync(mutation.file, 'utf8')
    if (source.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
    const mutated = source.replace(mutation.before, mutation.after)
    writeFileSync(join(workspace, mutation.file), mutated)
    const result = run(workspace, mutation.test, mutation.pattern)
    const output = `${result.stdout}${result.stderr}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure') ? 'timed-out'
      : result.error || /ECONNRESET|ECONNREFUSED|ENOTFOUND|remaining connection slots|too many clients|53300/i.test(output) ? 'invalid'
        : result.status === 0 ? 'survived' : result.status === 1 && /ERR_ASSERTION|expect\(locator\).*failed/s.test(output) && output.includes(mutation.failure) ? 'killed' : 'invalid'
    outcomes.push({ id: mutation.id, file: mutation.file, outcome, testSelection: `${mutation.test} / ${mutation.pattern}`,
      failureCriterion: mutation.failure, mutatedSha256: createHash('sha256').update(mutated).digest('hex') })
    console.log(`${outcome}: ${mutation.id}`)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }
mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/dashboard-service-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:service', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'Twelve explicit service identity, error/status, desktop response/retry and service-target/configuration regressions',
  tests: [httpTest, startupTest, nativeTest, environmentTest], outcomes,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) => [category, outcomes.filter((result) => result.outcome === category).length])),
  limitations: 'Hand-seeded scope through actual native UI/IPC, HTTP and disposable PostgreSQL/Auth. Transport interception only blocks a reserved unsafe test origin; Auth and application actions remain real. No whole-app score, hosted rollout or phone/browser qualification.'
}, null, 2) + '\n')
if (outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
