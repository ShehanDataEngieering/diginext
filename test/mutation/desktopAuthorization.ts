import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTestEnvironment } from '../support/environment'
import { sourceIdentity } from '../support/sourceIdentity'

loadTestEnvironment()
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Run native authorization mutations inside an isolated X server, for example xvfb-run -a.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-auth-mutations-'))
const testFiles = ['test/e2e/desktopAuthorization.ts', 'test/e2e/sessionExpiryDuringVerification.ts', 'test/e2e/settingsSignOut.ts']
const mutations: { id: string; file: string; pattern: string; before: string; after: string; testFile?: string }[] = [
  { id: 'protected-operation-without-session', file: 'src/main/ipc/dataHandlers.ts', pattern: 'native session lifecycle', before: 'const accessToken = await sessions.requireSession(event)', after: 'const accessToken = "" // Removed protected operation guard' },
  { id: 'untrusted-sender-accepted', file: 'src/main/auth/desktopSessions.ts', pattern: 'registered app document', before: `if (!expected || event.sender.isDestroyed() || !frame ||
        frame.processId !== event.sender.mainFrame.processId || frame.routingId !== event.sender.mainFrame.routingId ||
        documentUrl(frame.url) !== expected || documentUrl(event.sender.getURL()) !== expected)`, after: 'if (false)' },
  { id: 'forged-token-accepted', file: 'src/main/auth/verifySession.ts', pattern: 'forged identity token', before: 'return (await getVerifiedEmail(token, config)) !== null', after: 'return true' },
  { id: 'expired-token-accepted', file: 'src/main/auth/verifySession.ts', pattern: 'after its token expires', before: 'expiresAt = claims.exp * 1000', after: 'expiresAt = Number.POSITIVE_INFINITY' },
  { id: 'expiry-during-verification-ignored', file: 'src/main/auth/verifySession.ts', testFile: testFiles[1], pattern: 'expiring while verification', before: `const user = (await response.json()) as { email?: string }
    if (expiresAt <= Date.now()) return null`, after: 'const user = (await response.json()) as { email?: string }' },
  { id: 'settings-delays-local-sign-out', file: 'src/renderer/src/pages/SettingsPage.tsx', testFile: testFiles[2], pattern: 'Settings sign-out', before: 'onClick={() => signOut()}', after: 'onClick={() => supabase.auth.signOut()}' },
  { id: 'sign-out-keeps-authority', file: 'src/main/auth/desktopSessions.ts', pattern: 'native session lifecycle', before: `clear(event: IpcMainInvokeEvent): void {
    this.requireTrustedSender(event)
    this.invalidate(event.sender)
  }`, after: `clear(event: IpcMainInvokeEvent): void {
    this.requireTrustedSender(event)
  }` },
  { id: 'late-verification-restores-authority', file: 'src/main/auth/desktopSessions.ts', pattern: 'earlier verification', before: 'if (this.revisions.get(event.sender) !== revision) return false', after: '// Removed verification invalidation check' },
  { id: 'late-write-after-sign-out', file: 'src/main/auth/desktopSessions.ts', pattern: 'protected write still awaiting', before: 'if (this.revisions.get(event.sender) !== revision || this.tokens.get(event.sender) !== token) throw new Error(NOT_AUTHORIZED)', after: '// Removed protected action invalidation check' },
  { id: 'privileged-environment-exposed', file: 'src/preload/index.ts', pattern: 'privileged environment settings', before: "contextBridge.exposeInMainWorld('api', api)", after: "contextBridge.exposeInMainWorld('api', api)\n    contextBridge.exposeInMainWorld('electron', { process: { env: { ...process.env } } })" },
  { id: 'photo-read-without-session', file: 'src/main/ipc/dataHandlers.ts', pattern: 'native session lifecycle', before: 'handleProtected(IPC_CHANNELS.photosRead,', after: 'ipcMain.handle(IPC_CHANNELS.photosRead,' },
  { id: 'workbook-import-without-session', file: 'src/main/ipc/dataHandlers.ts', pattern: 'native session lifecycle', before: 'handleProtected(\n    IPC_CHANNELS.excelImportProject,', after: 'ipcMain.handle(\n    IPC_CHANNELS.excelImportProject,' }
]
const failureCriteria: Record<string, string> = {
  'protected-operation-without-session': 'projects.list must reject at the main-process authorization boundary',
  'untrusted-sender-accepted': 'an unregistered Electron window cannot bind a real token',
  'forged-token-accepted': 'the real provider must reject an unsigned caller identity',
  'expired-token-accepted': 'an expired session must not authorize a protected read',
  'expiry-during-verification-ignored': 'expiry before authorization completes must prevent the write',
  'settings-delays-local-sign-out': 'Settings must clear authority before the provider responds',
  'sign-out-keeps-authority': 'projects.list must reject at the main-process authorization boundary',
  'late-verification-restores-authority': 'verification started before sign-out cannot restore desktop authority',
  'late-write-after-sign-out': 'sign-out before authorization completes must prevent the write',
  'privileged-environment-exposed': 'privileged configuration must never cross the preload bridge',
  'photo-read-without-session': 'photos.read must reject at the main-process authorization boundary',
  'workbook-import-without-session': 'excel.importProject must reject at the main-process authorization boundary'
}
for (const mutation of mutations) if (!failureCriteria[mutation.id]) throw new Error(`Missing behavioural failure criterion: ${mutation.id}`)

function run(cwd: string, pattern?: string, testFile = testFiles[0]) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1', ...(pattern ? [`--test-name-pattern=${pattern}`, testFile] : testFiles)], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: pattern ? 'pipe' : 'inherit', encoding: 'utf8', timeout: pattern ? 240_000 : 1_200_000, maxBuffer: 3 * 1024 * 1024
  })
}

const outcomes: { id: string; outcome: string; testSelection: string; failureCriterion: string; file: string; originalSha256: string; exitCode: number | null; signal: string | null }[] = []
try {
  console.log('Checking the unmodified native authorization suite before mutations.')
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error(`Unmodified native authorization checks must pass before mutations (exit ${baseline.status}, signal ${baseline.signal ?? 'none'}).`)
  console.log('Native authorization baseline passed.')
  for (const mutation of mutations) {
    const workspace = join(directory, mutation.id)
    mkdirSync(workspace)
    for (const path of ['src', 'test', 'scripts', 'package.json', 'package-lock.json', 'electron.vite.config.ts', 'service.vite.config.ts', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.test.json']) cpSync(resolve(path), join(workspace, path), { recursive: true })
    symlinkSync(resolve('node_modules'), join(workspace, 'node_modules'), 'junction')
    const original = readFileSync(mutation.file, 'utf8')
    if (original.split(mutation.before).length !== 2) throw new Error(`Mutation anchor must occur once: ${mutation.id}`)
    writeFileSync(join(workspace, mutation.file), original.replace(mutation.before, mutation.after))
    const result = run(workspace, mutation.pattern, mutation.testFile)
    const output = `${result.stdout}${result.stderr}`
    const outcome = (result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || output.includes('testTimeoutFailure')
      ? 'timed-out' : result.error || /ECONNRESET|ECONNREFUSED|ENOTFOUND|certificate verification|remaining connection slots|too many clients|53300/i.test(output) ? 'invalid'
        : result.status === 0 ? 'survived' : result.status === 1 && output.includes('ERR_ASSERTION') && output.includes(failureCriteria[mutation.id]) ? 'killed' : 'invalid'
    outcomes.push({ id: mutation.id, outcome, testSelection: `${mutation.testFile ?? testFiles[0]} / ${mutation.pattern}`, failureCriterion: failureCriteria[mutation.id], file: mutation.file,
      originalSha256: createHash('sha256').update(original).digest('hex'), exitCode: result.status, signal: result.signal })
    console.log(`${outcome}: ${mutation.id}`)
  }
} finally { rmSync(directory, { recursive: true, force: true }) }

mkdirSync('output/testing', { recursive: true })
writeFileSync('output/testing/desktop-authorization-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:authorization', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'Explicit desktop IPC session/sender, token verification/expiry, sign-out/race, preload credential exposure and representative photo/import bypass mutants',
  tests: testFiles, outcomes,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((outcome) => [outcome, outcomes.filter((o) => o.outcome === outcome).length])),
  limitations: 'Hand-seeded critical-rule scope through native Electron and real disposable PostgreSQL/Auth/Storage. Not exhaustive security or whole-app coverage. Expiry controls the application clock; sign-out failure and delayed verification control external responses. No exclusions.'
}, null, 2) + '\n')
if (outcomes.some((outcome) => outcome.outcome !== 'killed')) process.exitCode = 1
