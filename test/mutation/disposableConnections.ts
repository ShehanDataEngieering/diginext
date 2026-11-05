import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

loadTestEnvironment()
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-connection-mutation-'))
const file = 'test/support/database.ts'
const before = 'const connectionString = values.POSTGRES_CONNECTION_STRING'
const after = `const url = new URL(values.POSTGRES_CONNECTION_STRING)
  url.searchParams.set('options', \`-c search_path=\${schema}\`)
  const connectionString = url.toString()`
const criterion = 'closed disposable inventories must not leave a different warm backend for every schema'
const run = (cwd: string) => spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', 'test/integration/disposableConnections.ts'], {
  cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
    DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
  encoding: 'utf8', timeout: 90_000, maxBuffer: 1024 * 1024
})
let outcome = 'invalid'
try {
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified disposable connection and isolation checks must pass before mutation.')
  for (const path of ['src', 'test', 'scripts', 'package.json', 'package-lock.json', 'electron.vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(directory, path), { recursive: true })
  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
  const source = readFileSync(file, 'utf8')
  if (source.split(before).length !== 2) throw new Error('Connection mutation anchor must occur once.')
  writeFileSync(join(directory, file), source.replace(before, after))
  const result = run(directory)
  const output = `${result.stdout}${result.stderr}`
  outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure') ? 'timed-out'
    : result.error || /remaining connection slots|too many clients|53300|ECONNRESET|ECONNREFUSED|ENOTFOUND/i.test(output) ? 'invalid'
      : result.status === 0 ? 'survived' : result.status === 1 && output.includes('ERR_ASSERTION') && output.includes(criterion) ? 'killed' : 'invalid'
  console.log(`${outcome}: startup-search-path-fragments-pools`)
} finally { rmSync(directory, { recursive: true, force: true }) }
mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/disposable-connections-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:connections', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'One explicit regression that recreates a provider backend pool for each owned test schema',
  tests: 'test/integration/disposableConnections.ts', outcomes: [{ id: 'startup-search-path-fragments-pools', outcome, file, failureCriterion: criterion }],
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) => [category, category === outcome ? 1 : 0])),
  limitations: 'Observed against the approved disposable Supavisor session pooler. Tracks only backend identities captured from this run; never terminates sessions. Not a general load test or whole-app mutation score.'
}, null, 2) + '\n')
if (outcome !== 'killed') process.exitCode = 1
