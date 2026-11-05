/** Explicit critical-rule mutants; each runs real public CLI or native Electron journeys. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

const guard = 'src/main/config/disposableEnvironment.ts'
const runtime = 'src/main/config/environment.ts'
const ui = 'src/renderer/src/pages/ItemUnitsPage.tsx'
const guardsOnly = process.argv.includes('--guards-only')
const mutations = [
  { id: 'implicit-test-file-selection', file: 'test/support/environment.ts', before: 'const filename = process.env.DIGINEXT_TEST_CONFIG', after: "const filename = process.env.DIGINEXT_TEST_CONFIG ?? '.env.test.local'", pattern: 'local test file requires explicit' },
  { id: 'arbitrary-project', file: guard, before: 'if (!DISPOSABLE_PROJECT_REFS.has(ref))', after: 'if (false)', pattern: 'unrecognized targets' },
  { id: 'missing-consent', file: guard, before: "if (values.DIGINEXT_TEST_DISPOSABLE !== 'true' || values.DATABASE_TYPE !== 'postgres')", after: 'if (false)', pattern: 'consent' },
  { id: 'missing-credentials', file: guard, before: 'if (!values.SUPABASE_SERVICE_ROLE_KEY?.trim() || !values.VITE_SUPABASE_ANON_KEY?.trim())', after: 'if (false)', pattern: 'consent' },
  { id: 'mixed-service-target', file: guard, before: 'if (!matchesDatabase || values.SUPABASE_URL !== apiUrl || values.VITE_SUPABASE_URL !== apiUrl)', after: 'if (false)', pattern: 'consent' },
  { id: 'unverified-tls', file: guard, before: "if (database.searchParams.get('sslmode') !== 'verify-full' || !database.searchParams.get('sslrootcert') ||\n      [...database.searchParams.keys()].some((key) => !['sslmode', 'sslrootcert'].includes(key)))", after: 'if (false)', pattern: 'consent' },
  { id: 'external-inventory-seed', file: guard, before: "if (values.SEED_XLSX_PATH?.trim())", after: 'if (false)', pattern: 'consent' },
  { id: 'known-production-project', file: guard, before: 'if (production.SUPABASE_URL === apiUrl || production.VITE_SUPABASE_URL === apiUrl ||\n        production.POSTGRES_CONNECTION_STRING === values.POSTGRES_CONNECTION_STRING)', after: 'if (false)', pattern: 'configured as production' },
  { id: 'renderer-ignores-explicit-target', file: runtime, before: 'readDisposableEnvironment(process.env.DIGINEXT_TEST_CONFIG, projectDirectory)', after: 'parse(readFileSync(filename))', pattern: 'test renderer build follows', testFile: 'test/integration/environmentSelection.ts' },
  { id: 'unguarded-electron-startup', file: runtime, before: 'assertDisposableTarget(values, options.projectDirectory)', after: '// Target guard removed', pattern: 'Electron test-mode startup' },
  { id: 'false-success-after-save-rejection', file: ui, before: '      setError(err instanceof Error ? err.message : String(err))\n    } finally {\n      setSaving(false)', after: "      setDialogUnit(null)\n      toast.success('Unit added')\n    } finally {\n      setSaving(false)", desktop: true },
  { id: 'successful-ipc-response-without-persistence', file: 'src/main/ipc/dataHandlers.ts', before: 'createItemUnit(db, input)', after: "Promise.resolve({ ...input, id: 1, itemName: 'Harness' })", desktop: true }
]
const selected = mutations.filter((m) => !guardsOnly || !m.desktop)
const values = guardsOnly ? undefined : loadTestEnvironment()
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-disposable-mutations-'))
const outcomes: { id: string; outcome: string; justification?: string; testSelection?: { file: string; pattern: string | null } }[] = [{
  id: 'implicit-legacy-selection', outcome: 'equivalent',
  justification: 'Fallback to .env is still always rejected by assertDisposableTarget because .env is also checked as production; equivalent for target safety, not an uncovered bypass.'
}]
const hashes = Object.fromEntries([...new Set(selected.map((m) => m.file))].map((file) => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]))

function run(cwd: string, desktop = false, pattern?: string, testFile?: string) {
  const args = ['--import', require.resolve('tsx'), '--test', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), testFile ?? (desktop ? 'test/e2e/inventory.ts' : 'test/integration/disposableGuard.ts')]
  return spawnSync(process.execPath, args, { cwd, env: { ...process.env,
    DIGINEXT_TEST_CONFIG: values ? (cwd === root ? process.env.DIGINEXT_TEST_CONFIG : join(cwd, '.env.test.local')) : '',
    DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures')
  }, encoding: 'utf8', timeout: desktop ? 210_000 : 180_000, maxBuffer: 2 * 1024 * 1024 })
}
function passed(result: ReturnType<typeof run>): boolean { return result.status === 0 && !result.error }

try {
  const guardBaseline = run(root)
  if (!passed(guardBaseline)) throw new Error(`Unmodified disposable guard baseline must pass first (exit ${guardBaseline.status}, signal ${guardBaseline.signal ?? 'none'}, error ${(guardBaseline.error as NodeJS.ErrnoException | undefined)?.code ?? 'none'}).`)
  if (!guardsOnly && !passed(run(root, true))) throw new Error('Unmodified native journey baseline must pass first.')
  for (const mutation of selected) {
    const workspace = join(directory, mutation.id)
    mkdirSync(workspace)
    for (const path of ['src', 'test', 'scripts', 'package.json', 'electron.vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(workspace, path), { recursive: true })
    symlinkSync(resolve('node_modules'), join(workspace, 'node_modules'), 'junction')
    if (values) writeFileSync(join(workspace, '.env.test.local'), Object.entries(values).map(([k,v]) => `${k}=${JSON.stringify(v)}`).join('\n'), { mode: 0o600 })
    const path = join(workspace, mutation.file)
    const source = readFileSync(path, 'utf8')
    if (source.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
    writeFileSync(path, source.replace(mutation.before, mutation.after))
    const result = run(workspace, mutation.desktop, mutation.pattern, mutation.testFile)
    const output = `${result.stdout}${result.stderr}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure')
      ? 'timed-out' : result.error ? 'invalid' : result.status === 0 ? 'survived'
        : result.status === 1 && /ERR_ASSERTION|expect\(locator\).*failed/.test(output) ? 'killed' : 'invalid'
    outcomes.push({ id: mutation.id, outcome, testSelection: { file: mutation.testFile ?? (mutation.desktop ? 'test/e2e/inventory.ts' : 'test/integration/disposableGuard.ts'), pattern: mutation.pattern ?? null } })
    console.log(`${outcome}: ${mutation.id}`)
    // Do not print provider bodies, credentials or child process logs.
  }
} finally { rmSync(directory, { recursive: true, force: true }) }
const report = {
  scope: guardsOnly ? 'Ten explicit disposable-target guard mutants' : 'Ten disposable guards and two real native save-result mutants',
  command: `npm run test:mutation:disposable${guardsOnly ? ' -- --guards-only' : ''}`,
  testedInputs,
  sourceSha256: hashes, createdAt: new Date().toISOString(), baseline: 'passed', outcomes,
  totals: Object.fromEntries(['killed','survived','timed-out','invalid','uncovered','equivalent'].map((outcome) => [outcome, outcomes.filter((o) => o.outcome === outcome).length])),
  limitations: 'Hand-seeded scope only. Assertion waits are behavioural failures; process/test budget timeouts are reported separately. No automatic or whole-app mutation score; one equivalent candidate explained in outcomes.'
}
mkdirSync('output/testing', { recursive: true })
writeFileSync(`output/testing/disposable-${guardsOnly ? 'guard-' : ''}mutation-report.json`, JSON.stringify(report, null, 2)+'\n')
if (outcomes.some((m) => !['killed', 'equivalent'].includes(m.outcome))) process.exitCode = 1
