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
if (process.platform === 'linux' && !process.env.DISPLAY) throw new Error('Photo mutations require isolated native Electron.')
const root = process.cwd()
const testedInputs = sourceIdentity()
const directory = mkdtempSync(join(tmpdir(), 'diginext-photo-mutations-'))
const native = 'test/e2e/photoService.ts'
const http = 'test/integration/photoService.ts'
const authorization = 'test/e2e/desktopAuthorization.ts'
const objects = 'src/service/privateObjects.ts'
const operations = 'src/service/photoOperations.ts'
const handlers = 'src/main/ipc/dataHandlers.ts'
const references = 'src/main/db/repositories/photoObjects.ts'
const privacy = 'else if (bucket.data?.public !== false)'
const mutations = [
  { id: 'photo-service-skips-authentication', file: 'src/service/server.ts', test: http, pattern: 'reject missing invalid and forged',
    before: 'if (!(await verifySession(token, options.auth)))', after: 'if (false)',
    failure: 'photo service must reject unverified object and photo-log operations' },
  { id: 'photo-log-write-runs-before-identity-rejection', file: 'src/service/server.ts', test: http, pattern: 'reject missing invalid and forged',
    before: 'if (!(await verifySession(token, options.auth)))',
    after: "if (!token && operation.kind === 'photo-log.create') await operation.execute(options.db)\n      if (!(await verifySession(token, options.auth)))",
    failure: 'rejected photo-log writes must leave persistence unchanged' },
  { id: 'disguised-non-image-content-is-accepted', file: 'src/service/photoRequest.ts', test: native, pattern: 'disguised non-image',
    before: 'if (!matchesImageFormat(bytes, input.extension))', after: 'if (false)',
    failure: 'unsupported image content must not be reported as a successful upload' },
  { id: 'service-upload-size-limit-is-removed', file: 'src/service/photoRequest.ts', test: http, pattern: 'rejects oversized uploads',
    before: 'if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES)', after: 'if (bytes.length === 0)',
    failure: 'photo service must reject content larger than the upload limit' },
  { id: 'public-bucket-is-accepted', file: objects, test: native, pattern: 'reported as a public bucket',
    before: privacy, after: 'else if (false)', failure: 'photo uploads must refuse a bucket reported as public' },
  { id: 'unknown-bucket-privacy-is-accepted', file: objects, test: native, pattern: 'confirmed private Storage metadata',
    before: privacy, after: 'else if (bucket.data?.public === true)', failure: 'photo uploads must refuse unknown Storage privacy metadata' },
  { id: 'failed-storage-upload-is-reported-as-successful', file: objects, test: native, pattern: 'gallery upload failure',
    before: "if (error) throw new Error('Object upload failed.')", after: 'if (error) return',
    failure: 'failed photo uploads must show an actionable error without adding a gallery photo' },
  { id: 'failed-storage-read-becomes-an-absent-photo', file: objects, test: native, pattern: 'photo read failures stay visible',
    before: "if (missing) return null\n        throw new Error('Private object storage is unavailable.')",
    after: 'return null', failure: 'failed photo reads must show an error instead of a missing-image success' },
  { id: 'storage-503-is-treated-as-not-found', file: objects, test: http, pattern: 'distinguishes a Storage outage',
    before: "const missing = error.status === 404 || (error.status === 400 &&\n          (error.statusCode === '404' || error.message === 'Object not found'))",
    after: "const missing = error.message === 'Object not found' || error.status === 404 || error.statusCode === '404'",
    failure: 'Storage outages must not be classified as missing-photo success' },
  { id: 'photo-log-delete-removes-a-shared-gallery-object', file: operations, test: native, pattern: 'still used by a unit gallery',
    before: 'if (await reservePhotoDeletion(db, reference)) await store().remove(reference)', after: 'if (true) await store().remove(reference)',
    failure: 'photo-log deletion must preserve an object still required by a current unit gallery' },
  { id: 'direct-photo-delete-ignores-reference-protection', file: operations, test: http, pattern: 'reject missing invalid and forged',
    before: 'if (!(await reservePhotoDeletion(db, reference))) throw new RequestError', after: 'if (false) throw new RequestError',
    failure: 'direct deletion must refuse referenced private photos' },
  { id: 'gallery-edit-omits-private-object-cleanup', file: handlers, test: native, pattern: 'gallery edits and unit deletion',
    before: 'const { unit, removedPhotoRefs } = await updateServiceUnit(accessToken, id, input)\n    for (const ref of removedPhotoRefs) await cleanupPhoto(accessToken, ref)',
    after: 'const { unit, removedPhotoRefs } = await updateServiceUnit(accessToken, id, input)',
    failure: 'removing a gallery photo must clean its unreferenced object' },
  { id: 'unit-delete-omits-private-object-cleanup', file: handlers, test: native, pattern: 'gallery edits and unit deletion',
    before: 'const { removedPhotoRefs } = await deleteServiceUnit(accessToken, id)\n    for (const ref of removedPhotoRefs) await cleanupPhoto(accessToken, ref)',
    after: 'const { removedPhotoRefs } = await deleteServiceUnit(accessToken, id)',
    failure: 'unit deletion must clean its remaining unreferenced gallery object' },
  { id: 'photo-log-tagging-ignores-the-destination-project', file: operations, test: native, pattern: 'photo-log project tagging',
    before: 'setPhotoLogProject(tx, id, projectId)', after: 'setPhotoLogProject(tx, id, null)',
    failure: 'photo-log tagging must return the saved project' },
  { id: 'workbook-reader-invents-an-absent-photo', file: 'src/main/service/photoClient.ts', test: native, pattern: 'workbook exports read photos',
    before: 'const data = await fetchPhoto(accessToken, reference)', after: 'const data = null',
    failure: 'workbook photo reads must use the authenticated service instead of direct client Storage' },
  { id: 'successful-photo-retry-retains-the-old-error', file: 'src/renderer/src/lib/useManagedPhoto.ts', test: native, pattern: 'photo read failures stay visible',
    before: 'setError(null)', after: '// Previous error is retained', failure: 'successful photo retry must clear the previous error' },
  { id: 'upload-failure-alert-is-hidden', file: 'src/renderer/src/components/PhotoGalleryField.tsx', test: native, pattern: 'gallery upload failure',
    before: '{error && <p role="alert"', after: '{false && <p role="alert"',
    failure: 'failed photo uploads must show an actionable error without adding a gallery photo' },
  { id: 'desktop-forwards-privileged-header-to-photo-service', file: 'src/main/service/inventoryClient.ts', test: native, pattern: 'photo upload gallery and view',
    before: 'headers: { Authorization:', after: "headers: { apikey: 'synthetic-private-header', Authorization:",
    failure: 'photo requests must not send privileged configuration' },
  { id: 'desktop-photo-read-skips-its-session-guard', file: handlers, test: authorization, pattern: 'native session lifecycle',
    before: 'handleProtected(IPC_CHANNELS.photosRead,', after: 'ipcMain.handle(IPC_CHANNELS.photosRead,',
    failure: 'photos.read must reject at the main-process authorization boundary' },
  { id: 'desktop-photo-import-skips-its-session-guard', file: handlers, test: authorization, pattern: 'native session lifecycle',
    before: 'handleProtected(IPC_CHANNELS.photosImport,', after: 'ipcMain.handle(IPC_CHANNELS.photosImport,',
    failure: 'photos.import must reject at the main-process authorization boundary' },
  { id: 'photo-log-relinks-a-retired-object', file: 'src/main/db/repositories/photoLog.ts', test: http, pattern: 'concurrent photo-log reference',
    before: 'await protectPhotoReferences(tx, [input.photoEvidenceRef])', after: '// Omitted reference protection',
    failure: 'a save must reject a photo whose physical deletion has already started' },
  { id: 'new-unit-relinks-a-retired-object', file: 'src/main/db/repositories/itemUnits.ts', test: http, pattern: 'concurrent new unit reference',
    before: 'await protectPhotoReferences(tx, [...(gallery ?? []), cover])\n\n    const result',
    after: '// Omitted reference protection\n\n    const result',
    failure: 'a save must reject a photo whose physical deletion has already started' },
  { id: 'edited-unit-relinks-a-retired-object', file: 'src/main/db/repositories/itemUnits.ts', test: http, pattern: 'concurrent edited unit reference',
    before: 'await protectPhotoReferences(tx, [...(gallery ?? []), cover])\n\n    await tx.query',
    after: '// Omitted reference protection\n\n    await tx.query',
    failure: 'a save must reject a photo whose physical deletion has already started' },
  { id: 'handover-relinks-a-retired-signature', file: 'src/main/db/repositories/handovers.ts', test: native, pattern: 'handovers reject a signature',
    before: 'await protectPhotoReferences(tx, [input.signatureRef])', after: '// Omitted signature reference protection',
    failure: 'handover creation must reject a signature whose object has been retired' },
  { id: 'cleanup-does-not-record-durable-deletion-intent', file: references, test: http, pattern: 'concurrent photo-log reference',
    before: "await tx.query('INSERT INTO photo_object_deletions (reference) VALUES (?) ON CONFLICT DO NOTHING', [reference])",
    after: '// Omitted durable deletion intent', failure: 'a save must reject a photo whose physical deletion has already started' },
  { id: 'cleanup-does-not-wait-for-reference-writers', file: references, test: http, pattern: 'save that is already committing',
    before: 'await lockPhoto(tx, reference)', after: '// Omitted cleanup coordination',
    failure: 'cleanup must wait for an in-flight reference save and preserve its original object' },
  { id: 'reference-writers-do-not-coordinate-with-cleanup', file: references, test: http, pattern: 'save that is already committing',
    before: 'await lockPhoto(db, reference)', after: '// Omitted writer coordination',
    failure: 'cleanup must wait for an in-flight reference save and preserve its original object' },
  { id: 'project-picker-hides-photo-read-failure', file: 'src/renderer/src/pages/ProjectPhotosPage.tsx', test: native, pattern: 'project photo picker explains',
    before: 'if (error) return <PhotoReadError', after: 'if (false) return <PhotoReadError',
    failure: 'project photo picker read failures must remain visible and retryable' },
  { id: 'handover-photo-lock-precedes-unit-locks', file: 'src/main/db/repositories/handovers.ts', test: native, pattern: 'consistent lock order',
    before: "await tx.query(`SELECT id FROM item_units WHERE id IN (${unitIds.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`, unitIds)",
    after: '// Omitted initial unit locks',
    failure: 'concurrent handover and unit save must both succeed without lock-order aborts' }
]

function run(cwd: string, testFile?: string, pattern?: string) {
  return spawnSync(process.execPath, ['--import', require.resolve('tsx'), '--test', '--test-concurrency=1',
    ...(pattern ? [`--test-name-pattern=${pattern}`] : []), ...(testFile ? [testFile] : [native, http])], {
    cwd, env: { ...process.env, DIGINEXT_TEST_CONFIG: resolve(process.env.DIGINEXT_TEST_CONFIG!),
      DIGINEXT_TEST_FIXTURE_DIRECTORY: process.env.DIGINEXT_TEST_FIXTURE_DIRECTORY ?? resolve(root, 'output/testing/fixtures') },
    stdio: pattern ? 'pipe' : 'inherit', encoding: 'utf8', timeout: pattern ? 240_000 : 900_000, maxBuffer: 3 * 1024 * 1024
  })
}
const outcomes: { id: string; file: string; outcome: string; testSelection: string; failureCriterion: string; mutatedSha256: string }[] = []
try {
  console.log('Checking actual native photo, private HTTP and selected desktop authorization journeys before mutations.')
  const baseline = run(root)
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmodified photo checks must pass before mutations.')
  const authorizationBaseline = run(root, authorization, 'native session lifecycle')
  if (authorizationBaseline.status !== 0 || authorizationBaseline.error) throw new Error('Unmodified desktop photo authorization must pass before mutations.')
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
writeFileSync('output/testing/photo-service-mutation-report.json', JSON.stringify({
  command: 'npm run test:mutation:photos', testedInputs, createdAt: new Date().toISOString(), baseline: 'passed',
  scope: 'Twenty-nine explicit photo identity/order, format/size, private bucket state, false upload/read success, shared-reference and concurrent cleanup, durable deletion intent, handover/unit lock order, saved tagging, workbook media, UI retry/feedback and privileged-header regressions',
  tests: [native, http, `${authorization} / native session lifecycle`], outcomes,
  totals: Object.fromEntries(['killed', 'survived', 'timed-out', 'invalid', 'uncovered', 'equivalent'].map((category) => [category, outcomes.filter((result) => result.outcome === category).length])),
  limitations: 'Hand-seeded scope through real native UI/IPC, HTTP, PostgreSQL, Auth and private Storage. Provider HTTP failure/metadata/delay controls and a real PostgreSQL trigger coordinate concurrent operations without replacing application actions. No whole-app score, immutable evidence completion, production access audit, hosting or phone/camera qualification.'
}, null, 2) + '\n')
if (outcomes.some((result) => result.outcome !== 'killed')) process.exitCode = 1
