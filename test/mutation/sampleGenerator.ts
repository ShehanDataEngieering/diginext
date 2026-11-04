/** Hand-seeded mutations of the sample CLI, checked through its real workbook output. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const sourcePath = resolve('scripts/createDummyImport.cjs')
const source = readFileSync(sourcePath, 'utf8')
const checkPath = resolve('test/integration/sampleGenerator.ts')
const reportPath = resolve('output/testing/sample-mutation-report.json')

function runChecks(generator: string) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', checkPath], {
    cwd: process.cwd(),
    env: { ...process.env, DIGINEXT_SAMPLE_GENERATOR: generator },
    encoding: 'utf8',
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024
  })
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    error: result.error,
    timedOut: (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT'
  }
}

const baseline = runChecks(sourcePath)
if (baseline.status !== 0 || baseline.error) {
  throw new Error(`Unmodified generator must pass before mutation testing.\n${baseline.output}`)
}

const mutations = [
  {
    id: 'missing-column-headers',
    before: 'const allRows = [...PADDING, HEADERS, ...DATA_ROWS]',
    after: 'const allRows = [...PADDING, ...DATA_ROWS]'
  },
  {
    id: 'invalid-import-format',
    before: "'diginext-project-inventory-v1'",
    after: "'unsupported-inventory-format'"
  },
  {
    id: 'wrong-project-identity',
    before: 'const PROJECT_ID = 9999',
    after: 'const PROJECT_ID = 9998'
  },
  {
    id: 'lost-serial-identity',
    before: "'BH-003'",
    after: "''"
  },
  {
    id: 'wrong-quantity-only-count',
    before: "'First Aid Kit', '4'",
    after: "'First Aid Kit', '3'"
  },
  {
    id: 'visible-import-metadata',
    before: 'wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }] }',
    after: 'wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }] }'
  }
]

type Outcome = 'killed' | 'survived' | 'timed-out' | 'invalid'
const outcomes: { id: string; outcome: Outcome }[] = []
const directory = mkdtempSync(join(tmpdir(), 'diginext-sample-mutations-'))
try {
  for (const mutation of mutations) {
    if (source.split(mutation.before).length !== 2) {
      throw new Error(`Mutation anchor must occur exactly once: ${mutation.id}`)
    }
    const filePath = join(directory, `${mutation.id}.cjs`)
    writeFileSync(filePath, source.replace(mutation.before, mutation.after))
    const result = runChecks(filePath)
    const outcome: Outcome = result.timedOut
      ? 'timed-out'
      : result.error
        ? 'invalid'
        : result.status === 0
          ? 'survived'
          : result.status === 1 && result.output.includes('ERR_ASSERTION')
            ? 'killed'
            : 'invalid'
    outcomes.push({ id: mutation.id, outcome })
    console.log(`${outcome}: ${mutation.id}`)
    if (outcome !== 'killed') console.error(result.output)
  }
} finally {
  rmSync(directory, { recursive: true, force: true })
}

const report = {
  scope: 'Sample workbook generator output contract; six hand-seeded regressions only',
  source: 'scripts/createDummyImport.cjs',
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  tests: 'test/integration/sampleGenerator.ts',
  createdAt: new Date().toISOString(),
  baseline: 'passed',
  outcomes,
  totals: {
    seeded: mutations.length,
    killed: outcomes.filter((result) => result.outcome === 'killed').length,
    survived: outcomes.filter((result) => result.outcome === 'survived').length,
    timedOut: outcomes.filter((result) => result.outcome === 'timed-out').length,
    invalid: outcomes.filter((result) => result.outcome === 'invalid').length
  },
  limitations: 'Not an automatically generated or whole-application mutation score. No live services are used.'
}
mkdirSync(dirname(reportPath), { recursive: true })
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
console.log(`Report: ${reportPath}`)
if (outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
