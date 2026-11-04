/** Scoped, hand-seeded mutations of environment routing. No live configuration is read. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const source = readFileSync('src/main/config/environment.ts', 'utf8')
const directory = mkdtempSync(join(tmpdir(), 'diginext-env-mutations-'))
const mutations = [
  ['legacy-file-fallback', 'join(options.projectDirectory, `.env.${options.mode}.local`)', "join(options.projectDirectory, '.env')"],
  ['missing-key-guard', 'if (missing.length > 0)', 'if (false)'],
  ['mixed-project-guard', 'if (!ref || !databaseMatches || values.SUPABASE_URL !== expectedUrl || values.VITE_SUPABASE_URL !== expectedUrl)', 'if (false)'],
  ['production-project-guard', 'if (production.SUPABASE_URL === values.SUPABASE_URL || production.POSTGRES_CONNECTION_STRING === values.POSTGRES_CONNECTION_STRING)', 'if (false)'],
  ['inherited-production-seed', "environment.SEED_XLSX_PATH = values.SEED_XLSX_PATH ?? ''", '// Removed seed isolation'],
  ['wrong-packaged-file', "join(options.resourcesDirectory, '.env')", "join(options.projectDirectory, '.env.production.local')"],
  ['server-settings-in-renderer', 'return {\n    VITE_SUPABASE_URL:', 'return {\n    ...values,\n    VITE_SUPABASE_URL:']
]

function run(module: string) {
  return spawnSync(process.execPath, ['--import', 'tsx', resolve('test/integration/environmentSelection.ts')], {
    env: { ...process.env, DIGINEXT_ENVIRONMENT_MODULE: module },
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024
  })
}

const baseline = run(resolve('src/main/config/environment.ts'))
if (baseline.status !== 0 || baseline.error) {
  rmSync(directory, { recursive: true, force: true })
  throw new Error(`Environment baseline failed.\n${baseline.stdout}${baseline.stderr}`)
}

const outcomes: { id: string; outcome: string }[] = []
try {
  copyFileSync('src/main/config/disposableEnvironment.ts', join(directory, 'disposableEnvironment.ts'))
  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
  for (const [id, before, after] of mutations) {
    if (source.split(before).length !== 2) throw new Error(`Mutation anchor must occur once: ${id}`)
    const module = join(directory, `${id}.ts`)
    writeFileSync(module, source.replace(before, after))
    const result = run(module)
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT'
      ? 'timed-out'
      : result.error
        ? 'invalid'
        : result.status === 0
          ? 'survived'
          : result.status === 1 && output.includes('ERR_ASSERTION')
            ? 'killed'
            : 'invalid'
    outcomes.push({ id, outcome })
    console.log(`${outcome}: ${id}`)
    if (outcome !== 'killed') console.error(output)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }

const report = {
  scope: 'Seven hand-seeded environment-routing regressions with synthetic fixtures only',
  source: 'src/main/config/environment.ts',
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  tests: 'test/integration/environmentSelection.ts',
  createdAt: new Date().toISOString(),
  baseline: 'passed',
  outcomes,
  totals: {
    seeded: mutations.length,
    killed: outcomes.filter((r) => r.outcome === 'killed').length,
    survived: outcomes.filter((r) => r.outcome === 'survived').length,
    timedOut: outcomes.filter((r) => r.outcome === 'timed-out').length,
    invalid: outcomes.filter((r) => r.outcome === 'invalid').length
  },
  limitations: 'This is a targeted environment-selection check, not a whole-application mutation score.'
}
const reportPath = resolve('output/testing/environment-mutation-report.json')
mkdirSync(dirname(reportPath), { recursive: true })
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
console.log(`Report: ${reportPath}`)
if (outcomes.some((r) => r.outcome !== 'killed')) process.exitCode = 1
