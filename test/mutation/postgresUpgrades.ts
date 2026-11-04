import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

loadTestEnvironment()
const root = process.cwd()
const testedInputs = sourceIdentity()
const sourcePath = 'src/main/db/migrations/runPostgres.ts'
const source = readFileSync(sourcePath, 'utf8')
const directory = mkdtempSync(join(tmpdir(), 'diginext-upgrade-mutations-'))
const mutations = [
  { id: 'repeat-applied-version', pattern: 'existing inventory upgrades once', replacements: [['if (applied.has(migration.version))', 'if (false)']] },
  { id: 'omit-version-record', pattern: 'existing inventory upgrades once', replacements: [["await tx.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [migration.version, migration.name])", '// Omitted version record']] },
  { id: 'non-atomic-upgrade', pattern: 'rejected version', replacements: [['await db.transaction(async (tx) => {', 'await (async (tx: DatabaseAdapter) => {'], ['\n  })\n}', '\n  })(db)\n}']] },
  { id: 'swallowed-upgrade-failure', pattern: 'rejected version', replacements: [['\n  })\n}', '\n  }).catch(() => {})\n}']] },
  { id: 'concurrent-upgrade-unlocked', pattern: 'two startup', replacements: [["await tx.query('SELECT pg_advisory_xact_lock(hashtext(current_database()), hashtext(current_schema() || ?))', [':diginext:migrations'])", '// Removed startup coordination']] },
  { id: 'historical-sqlite-replayed', pattern: 'a clean inventory initializes', replacements: [['entry.version >= 2', 'entry.version >= 1']] }
]
function run(cwd: string, pattern?: string) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), 'test/integration/postgresUpgrades.ts'], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    encoding: 'utf8', timeout: 90_000, maxBuffer: 2 * 1024 * 1024
  })
}
const outcomes: { id: string; outcome: string; testSelection: string }[] = []
try {
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified public upgrade checks must pass before mutations.')
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    mkdirSync(workspace)
    for (const path of ['src', 'test', 'scripts', 'package.json', 'electron.vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(workspace, path), { recursive: true })
    symlinkSync(resolve('node_modules'), join(workspace, 'node_modules'), 'junction')
    let mutated = source
    for (const [before, after] of mutation.replacements) {
      if (mutated.split(before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
      mutated = mutated.replace(before, after)
    }
    writeFileSync(join(workspace, sourcePath), mutated)
    const result = run(workspace, mutation.pattern)
    const output = `${result.stdout}${result.stderr}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure')
      ? 'timed-out' : result.error || /ECONNRESET|ECONNREFUSED|ENOTFOUND|certificate verification/i.test(output) ? 'invalid'
        : result.status === 0 ? 'survived' : result.status === 1 && output.includes('ERR_ASSERTION') ? 'killed' : 'invalid'
    outcomes.push({ id: mutation.id, outcome, testSelection: mutation.pattern })
    console.log(`${outcome}: ${mutation.id}`)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }
mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/postgres-upgrades-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:upgrades', testedInputs,
  scope: 'Six explicit PostgreSQL migration ledger, dialect, atomicity/failure and concurrency mutants',
  source: sourcePath, sourceSha256: createHash('sha256').update(source).digest('hex'), tests: 'test/integration/postgresUpgrades.ts',
  createdAt: new Date().toISOString(), baseline: 'passed', outcomes,
  totals: Object.fromEntries(['killed','survived','timed-out','invalid','uncovered','equivalent'].map((outcome) => [outcome, outcomes.filter((o) => o.outcome === outcome).length])),
  limitations: 'Hand-seeded scope, real disposable PostgreSQL and public startup/upgrade operations. Not whole-app coverage; native legacy/restart acceptance runs separately. No exclusions.'
}, null, 2)+'\n')
if (outcomes.some((outcome) => outcome.outcome !== 'killed')) process.exitCode = 1
