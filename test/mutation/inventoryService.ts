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
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Inventory service mutations require isolated native Electron.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-inventory-service-mutations-'))
const server = 'src/service/server.ts'
const operations = 'src/service/inventoryOperations.ts'
const units = 'src/main/db/repositories/itemUnits.ts'
const nativeTest = 'test/e2e/inventoryService.ts'
const httpTest = 'test/integration/inventoryService.ts'
const startupTest = 'test/integration/serviceStartup.ts'
const photoTest = 'test/e2e/desktopAuthorization.ts'
const mutations = [
  { id: 'inventory-operations-skip-service-authentication', file: server, test: httpTest, pattern: 'reject unsigned callers',
    before: 'if (!(await verifySession(token, options.auth)))', after: 'if (false)',
    failure: 'service must reject unsigned catalogue and assignment actions' },
  { id: 'write-runs-before-rejecting-unsigned-caller', file: server, test: httpTest, pattern: 'reject unsigned callers',
    before: 'if (!(await verifySession(token, options.auth)))',
    after: "if (operation.kind === 'items.create') await operation.execute(options.db)\n      if (!(await verifySession(token, options.auth)))",
    failure: 'unsigned requests must not change catalogue persistence' },
  { id: 'catalogue-write-bypasses-trusted-service', file: 'src/main/ipc/dataHandlers.ts', test: nativeTest, pattern: 'catalogue creation saves',
    before: '({ accessToken }, input: ItemInput) => createServiceItem(accessToken, input)',
    after: "async (_context, input: ItemInput) => (await import('../db/repositories/items')).createItem(db, input)",
    failure: 'catalogue creation must cross the authenticated service boundary' },
  { id: 'catalogue-create-reports-an-unsaved-item', file: operations, test: nativeTest, pattern: 'catalogue creation saves',
    before: "operation('items.create', 201, (db) => createItem(db, input))",
    after: "operation('items.create', 201, async () => ({ id: 1, ...input }))",
    failure: 'a catalogue write must persist its saved item' },
  { id: 'unit-edit-saves-another-physical-unit', file: operations, test: nativeTest, pattern: 'unit editing and quantity-only',
    before: 'saveItemUnit(db, id, input)', after: 'saveItemUnit(db, id + 1, input)',
    failure: 'unit editing must update the selected physical unit' },
  { id: 'unit-delete-leaves-stock-count-unchanged', file: units, test: nativeTest, pattern: 'unit editing and quantity-only',
    before: 'if (row) await syncInitialStock(db, Number(row.item_id))', after: '// Stock count is not refreshed',
    failure: 'unit deletion must update its item stock' },
  { id: 'assignment-batch-loses-its-transaction', file: units, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: 'export async function moveUnits(db: DatabaseAdapter, input: MoveUnitsInput): Promise<MoveUnitsResult> {\n  return db.transaction(async (tx) => {',
    after: 'async function withoutTransaction<T>(db: DatabaseAdapter, work: (tx: DatabaseAdapter) => Promise<T>): Promise<T> { return work(db) }\nexport async function moveUnits(db: DatabaseAdapter, input: MoveUnitsInput): Promise<MoveUnitsResult> {\n  return withoutTransaction(db, async (tx) => {',
    failure: 'failed assignment must roll back all unit and history changes' },
  { id: 'assignment-ignores-a-missing-unit', file: units, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: 'if (!unit) throw new Error(`Item unit ${unitId} not found`)', after: 'if (!unit) continue',
    failure: 'a rejected batch must not report a successful assignment' },
  { id: 'assignment-moves-retired-units', file: units, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: "if (unit.status === 'Retired-Damaged') {\n        skippedRetired++\n        continue\n      }", after: '// Retired units are no longer skipped',
    failure: 'assignment must move live and quantity-only units while skipping retired units' },
  { id: 'assignment-omits-movement-history', file: units, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: `      await tx.query(
        \`INSERT INTO transfers (date, item_id, serial_id, qty, from_project_id, to_project_id, transferred_by, authorized_by, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)\`,
        [
          input.date,
          unit.item_id,
          unit.serial_id,
          1,
          fromProjectId,
          input.toProjectId,
          input.transferredBy,
          input.authorizedBy,
          input.notes,
          'Completed'
        ]
      )`, after: '// No movement history is recorded',
    failure: 'successful assignments must retain movement history' },
  { id: 'returned-units-retain-in-use-status', file: units, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: "const newStatus: UnitStatus = input.toProjectId === null ? 'Available' : 'In Use'", after: "const newStatus: UnitStatus = 'In Use'",
    failure: 'returns and closeout must restore Available status' },
  { id: 'project-closeout-keeps-live-assignment', file: 'src/main/db/repositories/projects.ts', test: nativeTest, pattern: 'assignments returns and project closeout',
    before: 'if (unitIds.length > 0) {', after: 'if (false) {',
    failure: 'project closeout must release its live units' },
  { id: 'project-history-ignores-the-selected-project', file: operations, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: 'projectId === undefined ? listTransfers(db) : getTransfersByProject(db, projectId)', after: 'listTransfers(db)',
    failure: 'project history must exclude unrelated project movements' },
  { id: 'rejected-batch-is-reported-as-successful', file: operations, test: nativeTest, pattern: 'assignments returns and project closeout',
    before: "operation('units.move', 200, (db) => moveUnits(db, input))",
    after: "operation('units.move', 200, (db) => moveUnits(db, input).catch(() => ({ movedCount: 0, skippedRetired: 0 })))",
    failure: 'a rejected batch must not report a successful assignment' },
  { id: 'selected-service-inherits-another-project-auth-key', file: 'src/service/index.ts', test: startupTest, pattern: 'starts on an owned schema',
    before: 'if (development || disposable) process.env.SUPABASE_AUTH_KEY = process.env.VITE_SUPABASE_ANON_KEY',
    after: '// Inherited Auth key wins over the selected project',
    failure: 'disposable service identity must use the explicitly selected project key' },
  { id: 'unit-gallery-removal-loses-photo-cleanup', file: 'src/service/itemUnitOperations.ts', test: photoTest, pattern: 'attach a real photo',
    before: 'removedPhotoRefs: previous.photoRefs.filter((ref) => !kept.has(ref))', after: 'removedPhotoRefs: []',
    failure: 'unit gallery removal must preserve managed photo cleanup through the service' }
]

function run(cwd: string, testFile?: string, pattern?: string) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1',
    ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
    ...(testFile ? [testFile] : [nativeTest, httpTest, startupTest])], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: pattern ? 'pipe' : 'inherit', encoding: 'utf8', timeout: pattern ? 240_000 : 900_000, maxBuffer: 3 * 1024 * 1024
  })
}
const outcomes: { id: string; file: string; outcome: string; testSelection: string; failureCriterion: string; mutatedSha256: string }[] = []
try {
  console.log('Checking unmodified native inventory, HTTP authorization and built service startup before mutations.')
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified inventory service checks must pass before mutations.')
  const photoBaseline = run(root, photoTest, 'attach a real photo')
  if (photoBaseline.status !== 0 || photoBaseline.error) throw new Error('Unmodified managed photo journey must pass before mutations.')
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    copyMutationWorkspace(workspace, testedInputs.inputs)
    const source = readFileSync(join(workspace, mutation.file), 'utf8')
    if (source.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
    const mutated = source.replace(mutation.before, mutation.after)
    writeFileSync(join(workspace, mutation.file), mutated)
    const result = run(workspace, mutation.test, mutation.pattern)
    const outcome = classifyMutation(result, mutation.failure)
    outcomes.push({ id: mutation.id, file: mutation.file, outcome, testSelection: `${mutation.test} / ${mutation.pattern}`,
      failureCriterion: mutation.failure, mutatedSha256: createHash('sha256').update(mutated).digest('hex') })
    console.log(`${outcome}: ${mutation.id}`)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }
mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/inventory-service-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:inventory-service', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'Sixteen explicit service authorization/order, saved-state, unit identity/stock, batch atomicity/retirement/history, closeout, selected Auth key and managed photo regressions',
  tests: [nativeTest, httpTest, startupTest, photoTest], outcomes,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) => [category, outcomes.filter((result) => result.outcome === category).length])),
  limitations: 'Hand-seeded scope through real native UI/IPC, HTTP, PostgreSQL, Auth and Storage. No whole-app score, privileged-client removal, hosted deployment or scanner qualification. Baseline photo selection is separate; other authorization cases are not claimed by this report.'
}, null, 2) + '\n')
if (outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
