/**
 * Integration test for authenticated photo HTTP operations and workbook output:
 *   • Photos — upload → read (buffer + data URL) → delete, through the real
 *              service and private Storage, with owned DB/Auth/Storage fixtures.
 *   • Excel export — workbook generation + real photo embedding, verified by
 *                    re-reading the produced .xlsx, and round-tripped through
 *                    the importer's parser so export↔import stay compatible.
 *   • Auth         — the reject paths of verifySession (empty / invalid token).
 *                    Photo operations additionally require a real owned staff token.
 *
 * Run: npx tsx test/integration/exportPhotosAuth.ts   (from the project root)
 */
import { loadTestEnvironment } from '../support/environment'
import { recordFixture } from '../support/fixtures'
import { createTestDatabase } from '../support/database'
import { createTestAccount, signInTestAccount } from '../support/authAccount'
import { startTestService } from '../support/service'
import { removeTestPhoto } from '../support/photo'
import { upgradePostgresDatabase } from '../../src/main/db/migrations/runPostgres'
import { writeFileSync, unlinkSync, mkdtempSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import ExcelJS from 'exceljs'
import { read as xlsxRead } from 'xlsx'
import {
  buildProjectInventoryWorkbook,
  exportFileName,
  readExportMarker
} from '../../src/main/excel/exportProjectSheet'
import { parseImportedSheet } from '../../src/main/excel/parseImportedSheet'
import { readPhotoUpload } from '../../src/main/photos/photoStore'
import { uploadPhoto, fetchPhoto, fetchPhotoBuffer, cleanupPhoto } from '../../src/main/service/photoClient'
import { verifySession } from '../../src/main/auth/verifySession'
import type { Item, ItemUnitWithDetails, Project } from '../../src/shared/ipc'

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, cond: boolean, detail?: string): void {
  if (cond) { passed++; console.log(`  \x1b[32m✓\x1b[0m ${label}`) }
  else { failed++; failures.push(label + (detail ? ` — ${detail}` : '')); console.log(`  \x1b[31m✗ ${label}\x1b[0m${detail ? ` — ${detail}` : ''}`) }
}
function eq(label: string, actual: unknown, expected: unknown): void {
  check(label, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

// Two valid RGBA pixels.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII='

const project: Project = {
  id: 4242, name: 'Export Test Site', location: 'Nowhere',
  updatedBy: 'tester', lastUpdatedDate: '2026-06-18', status: 'active'
}
const items: Item[] = [{ id: 1, category: 'Safety', name: 'Harness', initialStock: 2 }]

function unit(over: Partial<ItemUnitWithDetails>): ItemUnitWithDetails {
  return {
    movementRevision: 0, removedFromInventory: false, id: 1, itemId: 1, serialId: 'X-1', assignedProjectId: project.id, auditDate: '2026-06-01',
    remarks: null, status: 'In Use', photoEvidenceRef: null,
    itemCategory: 'Safety', itemName: 'Harness', projectName: project.name,
    retiredFromProjectName: null, retiredFromProjectId: null, photoRefs: [],
    ...over
  }
}

async function countImages(file: string): Promise<number> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  let n = 0
  wb.eachSheet((ws) => { n += ws.getImages().length })
  return n
}

async function main(): Promise<void> {
  const environment = loadTestEnvironment()
  const database = await createTestDatabase()
  let account: Awaited<ReturnType<typeof createTestAccount>> | undefined
  let service: Awaited<ReturnType<typeof startTestService>> | undefined
  const tmp = mkdtempSync(join(tmpdir(), 'diginext-export-'))
  const pngPath = join(tmp, 'pixel.png')
  writeFileSync(pngPath, Buffer.from(PNG_BASE64, 'base64'))

  const noPhotoXlsx = join(tmp, 'no-photo.xlsx')
  const withPhotoXlsx = join(tmp, 'with-photo.xlsx')
  let photoRef: string | null = null
  let ownership: ReturnType<typeof recordFixture> | undefined

  try {
    await upgradePostgresDatabase(database.db)
    account = await createTestAccount()
    const { token } = await signInTestAccount(account.email, account.password)
    service = await startTestService(database.db)
    process.env.DIGINEXT_SERVICE_URL = service.url
    process.env.DIGINEXT_ENV = 'test'
    const readPhoto = (reference: string) => fetchPhotoBuffer(token, reference)
    // =====================================================================
    console.log('Authenticated photos — upload / read / delete round-trip (private Storage)')
    // =====================================================================
    photoRef = (await uploadPhoto(token, readPhotoUpload(pngPath))).reference
    ownership = recordFixture({ kind: 'photo', id: photoRef, projectRef: environment.DIGINEXT_TEST_PROJECT_REF })
    check('importPhoto returns a reference', !!photoRef, `ref=${photoRef}`)

    const buf = await readPhoto(photoRef)
    check('readPhotoBuffer returns the image', buf !== null && buf.buffer.length > 0)
    eq('readPhotoBuffer reports png extension', buf?.extension, 'png')

    const dataUrl = await fetchPhoto(token, photoRef)
    check('readPhotoDataUrl returns a PNG data URL', !!dataUrl && dataUrl.startsWith('data:image/png;base64,'),
      `got ${dataUrl?.slice(0, 32)}…`)

    // =====================================================================
    console.log('\nExcel export — workbook generation + photo embedding')
    // =====================================================================
    eq('exportFileName follows convention', exportFileName(project), 'Inventory - Export Test Site.xlsx')

    // Baseline: export with NO unit photo (still embeds the logo).
    const wbNoPhoto = await buildProjectInventoryWorkbook(readPhoto, project, items, [unit({ photoEvidenceRef: null })], [])
    await wbNoPhoto.xlsx.writeFile(noPhotoXlsx)
    const baseImages = await countImages(noPhotoXlsx)
    check('baseline workbook has the logo image', baseImages >= 1, `images=${baseImages}`)

    // Same export but the unit now carries the uploaded photo reference.
    const wbWithPhoto = await buildProjectInventoryWorkbook(
      readPhoto, project, items, [unit({ photoEvidenceRef: photoRef })], []
    )
    await wbWithPhoto.xlsx.writeFile(withPhotoXlsx)
    const withImages = await countImages(withPhotoXlsx)
    eq('unit photo is embedded (one extra image vs baseline)', withImages, baseImages + 1)

    // =====================================================================
    console.log('\nExcel export — re-readable + import-compatible')
    // =====================================================================
    const wb = xlsxRead(Buffer.from(await wbWithPhoto.xlsx.writeBuffer()), { type: 'buffer' })
    const marker = readExportMarker(wb)
    check('export embeds a readable marker', marker !== null)
    eq('marker carries the project id', marker?.projectId, project.id)
    eq('marker carries the project name', marker?.projectName, project.name)

    const parsed = parseImportedSheet(withPhotoXlsx)
    check('exported sheet parses back', parsed !== null)
    const serials = parsed?.itemBlocks.flatMap((b) => b.units.map((u) => u.serialId)) ?? []
    check('exported unit round-trips through the parser', serials.includes('X-1'),
      `parsed serials: ${JSON.stringify(serials)}`)

    // =====================================================================
    console.log('\nPhoto store — delete cleans up')
    // =====================================================================
    await cleanupPhoto(token, photoRef)
    // Verify actual provider absence as well as the application operation.
    const headers = { apikey: environment.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${environment.SUPABASE_SERVICE_ROLE_KEY}` }
    const missing = await fetch(`${environment.SUPABASE_URL}/storage/v1/object/photos/${photoRef}`, { headers })
    const notFound = missing.status === 404 || (missing.status === 400 &&
      Number(((await missing.json()) as { statusCode?: string }).statusCode) === 404)
    check('deleted photo is confirmed absent by Storage', notFound)
    if (notFound) {
      ownership.forget()
      ownership = undefined
      photoRef = null
    }

    // =====================================================================
    console.log('\nAuth — verifySession rejects bad input (accept path needs a live token)')
    // =====================================================================
    eq('empty token rejected', await verifySession(''), false)
    eq('invalid token rejected', await verifySession('not-a-real-jwt.deadbeef.xyz'), false)
  } finally {
    try {
      if (photoRef) {
        await removeTestPhoto(photoRef)
        ownership?.forget()
      }
    } finally {
      try { await service?.cleanup() } finally {
        try { await account?.cleanup() } finally {
          try { await database.cleanup() } finally {
            for (const f of [pngPath, noPhotoXlsx, withPhotoXlsx]) { try { unlinkSync(f) } catch { /* ignore */ } }
            rmSync(tmp, { recursive: true, force: true })
          }
        }
      }
    }
  }

  console.log(`\n${'─'.repeat(60)}`)
  console.log(`\x1b[1m${passed} passed, ${failed} failed\x1b[0m`)
  if (failed > 0) {
    console.log('\nFailures:')
    for (const f of failures) console.log(`  • ${f}`)
    process.exit(1)
  }
  console.log('Export / photo / auth surfaces verified.')
}

main().catch((error) => {
  console.error(error instanceof Error && error.message.startsWith('[disposable-test]')
    ? '[disposable-test] Disposable environment preflight rejected the test configuration.'
    : 'Guarded photo/export checks failed; owned fixture recovery records are retained when cleanup cannot complete.')
  process.exit(1)
})
