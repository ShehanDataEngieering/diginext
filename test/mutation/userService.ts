import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'
import { copyMutationWorkspace } from '../support/mutationWorkspace'
import { classifyMutation } from '../support/mutationResult'

loadTestEnvironment()
const root = process.cwd()
const native = 'test/e2e/userService.ts'
const http = 'test/integration/userManagement.ts'
const provider = 'src/service/userManagement.ts'
const ui = 'src/renderer/src/pages/UserManagementSection.tsx'
const testedInputs = sourceIdentity()
const output = resolve(process.env.DIGINEXT_USER_MUTATION_DIRECTORY ?? 'output/testing/ticket08/mutations')
mkdirSync(output, { recursive: true, mode: 0o700 })
const lock = '/home/shehanp12/Projects/test/diginext/output/testing/coordination/live-heavy.lock'
type Mutation = { id: string; file: string; test: string; pattern: string; before: string; after: string; failure: string }
const mutations: Mutation[] = [
  { id: 'legacy-duplicate-code-ignored', file: provider, test: http, pattern: 'safe duplicate conflicts',
    before: "'error_code' in failure ? failure.error_code : 'code' in failure ? failure.code : ''", after: "'code' in failure ? failure.code : ''",
    failure: 'duplicate account creation must preserve safe conflict feedback' },
  ...(['list', 'create', 'delete', 'set-password', 'set-disabled'] as const).map((operation, index) => ({
    id: `main-${operation}-guard`, file: 'src/main/ipc/dataHandlers.ts', test: native, pattern: 'native account boundary',
    before: 'const accessToken = await sessions.requireSession(event)',
    after: `const accessToken = channel === 'users:${operation}' ? '' : await sessions.requireSession(event)`,
    failure: `account operation ${index} must deny unbound caller at main`
  })),
  { id: 'main-trusts-caller-token', file: 'src/main/ipc/dataHandlers.ts', test: native, pattern: 'native account boundary',
    before: '=> listUsers(accessToken))', after: '=> listUsers(_token))', failure: 'ordinary staff retain account management' },
  { id: 'main-uses-privileged-key', file: 'src/main/auth/verifySession.ts', test: native, pattern: 'native account boundary',
    before: 'const key = process.env.VITE_SUPABASE_ANON_KEY', after: 'const key = process.env.SUPABASE_SERVICE_ROLE_KEY', failure: 'main verification must use only the public Auth key' },
  ...[{ id: 'service-auth-bypassed', after: 'if (false)' }, { id: 'service-trusts-any-bearer', after: 'if (!token)' }].map(({ id, after }) => ({
    id, file: 'src/service/server.ts', test: http, pattern: 'HTTP rejects unsigned', before: 'if (!(await verifySession(token, options.auth)))', after, failure: 'account HTTP must reject unverified callers'
  })),
  { id: 'expired-session-accepted', file: 'src/main/auth/verifySession.ts', test: http, pattern: 'HTTP rejects unsigned',
    before: 'expiresAt = claims.exp * 1000', after: 'expiresAt = Number.POSITIVE_INFINITY', failure: 'account HTTP must reject expired sessions' },
  { id: 'last-account-deleted', file: provider, test: http, pattern: 'last-account protection',
    before: 'if (existing.length <= 1)', after: 'if (false)', failure: 'last-account deletion must be refused by the real application operation' },
  { id: 'directory-truncated', file: provider, test: http, pattern: 'last-account protection',
    before: 'if (users.length < 200)', after: 'if (true)', failure: 'account directory must include every provider page' },
  { id: 'provider-failure-success', file: 'src/service/server.ts', test: http, pattern: 'HTTP provider failures',
    before: 'response.writeHead(503)', after: 'response.writeHead(200)', failure: 'account provider failure must never report success' },
  { id: 'provider-private-fields-exposed', file: provider, test: http, pattern: 'last-account protection',
    before: 'return { id: user.id, email: user.email', after: 'return { ...value, id: user.id, email: user.email', failure: 'account DTO must expose only public fields' },
  { id: 'provider-timestamp-validation-removed', file: provider, test: http, pattern: 'malformed successful',
    before: "if (key in value && value[key] != null && typeof value[key] !== 'string')", after: 'if (false)', failure: 'malformed provider account fields must fail closed' },
  { id: 'short-password-accepted', file: provider, test: http, pattern: 'HTTP provider failures',
    before: "if (typeof password !== 'string' || password.length < 8)", after: 'if (false)', failure: 'account passwords must preserve minimum length' },
  { id: 'directory-retry-disabled', file: ui, test: native, pattern: 'directory failure',
    before: 'onClick={() => load()}>Retry users', after: 'onClick={() => undefined}>Retry users', failure: 'directory retry must recover the saved staff account' },
  { id: 'create-password-discarded-on-failure', file: ui, test: native, pattern: 'provider failures retain',
    before: "} catch (err) {\n      const message = operationErrorMessage(err)\n      setError(message)\n      toast.error('Could not create user'",
    after: "} catch (err) {\n      setNewPassword('')\n      const message = operationErrorMessage(err)\n      setError(message)\n      toast.error('Could not create user'", failure: 'account create failure must retain the masked password' },
  { id: 'reset-password-discarded-on-failure', file: ui, test: native, pattern: 'provider failures retain',
    before: "toast.error('Could not update password', {", after: "setPwValue(''); toast.error('Could not update password', {", failure: 'account password failure must retain the masked password' }
]
// Validate every exact anchor before allocating live fixtures.
for (const mutation of mutations) if (readFileSync(mutation.file, 'utf8').split(mutation.before).length !== 2) throw new Error(`Exact mutation anchor missing or ambiguous: ${mutation.id}`)
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const results: { id: string; outcome: string; originalSha256: string; mutatedSha256: string; status: number | null; signal: string | null; failureCriterion: string }[] = []
let baseline = 'not-run'
let completed = false
const report = () => writeFileSync(join(output, 'report.json'), JSON.stringify({ testedInputs, baseline, completed,
  command: 'npm run test:mutation:users', scope: '20 explicit account IPC/session/provider/last-account/DTO/failure/retry regressions; no whole-app score',
  planned: mutations.map(({ id, file, test, pattern, failure }) => ({ id, file, test, pattern, failure })), results,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((outcome) => [outcome, outcome === 'uncovered' ? mutations.length - results.length : results.filter((r) => r.outcome === outcome).length])) }, null, 2) + '\n')
function run(cwd: string, mutation?: Mutation) {
  const args = ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1',
    ...(mutation ? [`--test-name-pattern=${mutation.pattern}`, mutation.test] : [native, http,
      'test/integration/serviceStartup.ts',
      'test/e2e/sessionExpiryDuringVerification.ts', 'test/e2e/settingsSignOut.ts'])]
  // The time budget begins inside the lease, never while waiting in its queue.
  return spawnSync('flock', ['-x', lock, 'timeout', mutation ? '300' : '1800', process.execPath, ...args], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: resolve(root, 'output/testing/ticket08/mutation-fixtures') },
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024
  })
}
const directory = mkdtempSync(join(tmpdir(), 'diginext-user-mutants-'))
try {
  const base = run(root)
  writeFileSync(join(output, 'baseline.log'), `${base.stdout}${base.stderr}`, { mode: 0o600 })
  baseline = base.status === 0 && !base.error ? 'passed' : base.status === 124 ? 'timed-out' : 'failed'
  report()
  if (baseline !== 'passed') throw new Error('Consolidated unmodified baseline must pass before account mutations.')
  for (const mutation of mutations) {
    const cwd = join(directory, mutation.id)
    try {
      copyMutationWorkspace(cwd, testedInputs.inputs)
      const original = readFileSync(join(cwd, mutation.file), 'utf8')
      const changed = original.replace(mutation.before, mutation.after)
      writeFileSync(join(cwd, mutation.file), changed)
      const result = run(cwd, mutation)
      const outcome = result.status === 124 ? 'timed-out' : classifyMutation(result, mutation.failure)
      writeFileSync(join(output, `${mutation.id}.log`), `${result.stdout}${result.stderr}`, { mode: 0o600 })
      results.push({ id: mutation.id, outcome, originalSha256: hash(original), mutatedSha256: hash(changed), status: result.status, signal: result.signal, failureCriterion: mutation.failure })
      console.log(`${outcome}: ${mutation.id}`)
      report()
    } finally { rmSync(cwd, { recursive: true, force: true }) }
  }
  completed = true
} finally { rmSync(directory, { recursive: true, force: true }); report() }
if (!completed || results.some((result) => result.outcome !== 'killed')) process.exitCode = 1
