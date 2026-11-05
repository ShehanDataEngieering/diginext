import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

loadTestEnvironment()
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Native search mutations require a display, preferably xvfb-run -a.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-search-mutations-'))
const repository = 'src/main/db/repositories/itemUnits.ts'
const page = 'src/renderer/src/pages/ItemUnitsPage.tsx'
const transfers = 'src/renderer/src/pages/TransferLogPage.tsx'
const exactClause = "clauses.push(serialId ? 'u.serial_id = ?' : 'FALSE')"
const mutations = [
  { id: 'human-serial-predicate-removed', file: repository, pattern: 'unit serial search', before: `if (filter?.serialSearch?.trim()) {
    clauses.push('strpos(lower(u.serial_id), lower(?)) > 0')
    params.push(filter.serialSearch.trim())
  }`, after: '// Removed human search predicate', failure: 'serial search must exclude a different unit' },
  { id: 'renderer-omits-serial-search', file: page, pattern: 'unit serial search', before: 'if (serialSearch.trim()) filter.serialSearch = serialSearch', after: '// Search is not forwarded', failure: 'serial search must exclude a different unit' },
  { id: 'exact-serial-predicate-removed', file: repository, pattern: 'exact Serial/ID', before: `if (filter?.serialId !== undefined) {
    const serialId = filter.serialId.trim()
    clauses.push(serialId ? 'u.serial_id = ?' : 'FALSE')
    if (serialId) params.push(serialId)
  }`, after: '// Removed identity predicate', failure: 'exact Serial/ID lookup must not return prefix case or punctuation variants' },
  { id: 'exact-lookup-folds-case', file: repository, pattern: 'exact Serial/ID', before: exactClause, after: "clauses.push(serialId ? 'lower(u.serial_id) = lower(?)' : 'FALSE')", failure: 'exact Serial/ID lookup must not return prefix case or punctuation variants' },
  { id: 'exact-lookup-accepts-prefix', file: repository, pattern: 'exact Serial/ID', before: exactClause, after: "clauses.push(serialId ? 'strpos(u.serial_id, ?) = 1' : 'FALSE')", failure: 'exact Serial/ID lookup must not return prefix case or punctuation variants' },
  { id: 'blank-identity-returns-every-unit', file: repository, pattern: 'exact Serial/ID', before: exactClause, after: "clauses.push(serialId ? 'u.serial_id = ?' : 'TRUE')", failure: 'exact Serial/ID lookup must preserve identifier semantics including blank input' },
  { id: 'human-search-treats-id-characters-as-wildcards', file: repository, pattern: 'unit serial search', before: "clauses.push('strpos(lower(u.serial_id), lower(?)) > 0')", after: `clauses.push("u.serial_id ILIKE '%' || ? || '%'")`, failure: 'wildcards are literal Serial/ID characters in human search' },
  { id: 'serial-project-union', file: repository, pattern: 'unit serial search', before: "clauses.join(' AND ')", after: "clauses.join(' OR ')", failure: 'serial and project filters must intersect' },
  { id: 'older-search-replaces-newer-results', file: page, pattern: 'older response', before: 'if (request !== latestLoad.current) return', after: '// Stale result is applied', failure: 'later unit search must survive an earlier response arriving last' },
  { id: 'completed-action-reloads-stale-filter', file: page, pattern: 'pending delete', before: 'const filter = currentFilter.current', after: `const filter: ItemUnitFilter = {}
      if (itemFilter !== ALL) filter.itemId = Number(itemFilter)
      if (projectFilter !== ALL) filter.projectId = projectFilter === UNASSIGNED ? null : Number(projectFilter)
      if (statusFilter !== ALL) filter.status = statusFilter
      if (serialSearch.trim()) filter.serialSearch = serialSearch`, failure: 'completed delete must reload the currently selected search' },
  { id: 'transfer-search-ignored', file: transfers, pattern: 'transfer search', before: 'if (!query) return true', after: 'if (true) return true', failure: 'transfer search must exclude other serials' },
  { id: 'transfer-project-filter-ignored', file: transfers, pattern: 'transfer search', before: `if (projectFilter !== ALL_PROJECTS &&
          t.fromProjectId !== Number(projectFilter) && t.toProjectId !== Number(projectFilter)) return false`, after: '// Project filter ignored', failure: 'transfer search and project filter must intersect' }
]

function run(cwd: string, pattern?: string) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), 'test/e2e/serialSearch.ts'], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: pattern ? 'pipe' : 'inherit', encoding: 'utf8', timeout: pattern ? 240_000 : 900_000, maxBuffer: 3 * 1024 * 1024
  })
}
const outcomes: { id: string; file: string; outcome: string; testSelection: string; failureCriterion: string; mutatedSha256: string }[] = []
try {
  console.log('Checking the unmodified native search suite before mutations.')
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified native search checks must pass before mutations.')
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    mkdirSync(workspace)
    for (const path of ['src', 'test', 'scripts', 'package.json', 'package-lock.json', 'electron.vite.config.ts', 'service.vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(workspace, path), { recursive: true })
    symlinkSync(resolve('node_modules'), join(workspace, 'node_modules'), 'junction')
    const source = readFileSync(mutation.file, 'utf8')
    if (source.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
    const mutated = source.replace(mutation.before, mutation.after)
    writeFileSync(join(workspace, mutation.file), mutated)
    const result = run(workspace, mutation.pattern)
    const output = `${result.stdout}${result.stderr}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure') ? 'timed-out'
      : result.error || /ECONNRESET|ECONNREFUSED|ENOTFOUND|remaining connection slots|too many clients|53300/i.test(output) ? 'invalid'
        : result.status === 0 ? 'survived' : result.status === 1 && /ERR_ASSERTION|expect\(locator\).*failed/s.test(output) && output.includes(mutation.failure) ? 'killed' : 'invalid'
    outcomes.push({ id: mutation.id, file: mutation.file, outcome, testSelection: mutation.pattern, failureCriterion: mutation.failure, mutatedSha256: createHash('sha256').update(mutated).digest('hex') })
    console.log(`${outcome}: ${mutation.id}`)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }
mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/serial-search-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:search', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'Twelve explicit human/exact lookup, project intersection, renderer routing/stale response/action completion and transfer search regressions',
  tests: 'test/e2e/serialSearch.ts', outcomes,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) => [category, outcomes.filter((result) => result.outcome === category).length])),
  limitations: 'Hand-seeded scope through actual native UI/IPC and disposable persistence. Delays only real external Auth responses. Not a whole-app score, scanner/hardware qualification or unknown-code policy.'
}, null, 2) + '\n')
if (outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
