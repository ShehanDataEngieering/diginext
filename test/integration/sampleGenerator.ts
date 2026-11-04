/** Offline end-to-end contract: the real sample CLI produces an importable workbook. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { readFile } from 'xlsx'
import { parseImportedSheet } from '../../src/main/excel/parseImportedSheet'

function generateSample(): { directory: string; filePath: string } {
  const directory = mkdtempSync(join(tmpdir(), 'diginext-sample-'))
  try {
    const scriptDirectory = join(directory, 'scripts')
    mkdirSync(scriptDirectory)
    const script = join(scriptDirectory, 'createDummyImport.cjs')
    copyFileSync(
      process.env.DIGINEXT_SAMPLE_GENERATOR ?? resolve('scripts/createDummyImport.cjs'),
      script
    )
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction')
    execFileSync(process.execPath, [script], { cwd: directory, stdio: 'pipe' })
    return { directory, filePath: join(directory, 'dummy-import.xlsx') }
  } catch (error) {
    rmSync(directory, { recursive: true, force: true })
    throw error
  }
}

test('generated sample imports with its project, eight identified units and four quantity-only kits', () => {
  const sample = generateSample()
  try {
    const parsed = parseImportedSheet(sample.filePath)
    assert.ok(parsed, 'the generated workbook must be accepted by the real import parser')
    assert.deepEqual(
      {
        projectId: parsed.marker.projectId,
        projectName: parsed.marker.projectName,
        itemNames: parsed.itemBlocks.map((item) => item.itemName),
        serials: parsed.units.filter((unit) => unit.serialId !== null).map((unit) => unit.serialId),
        kitQuantity: parsed.itemBlocks.find((item) => item.itemName === 'First Aid Kit')?.declaredQty
      },
      {
        projectId: 9999,
        projectName: 'Test Import - Stockholm',
        itemNames: ['Body Harness', 'Safety Helmet', 'Cable Crimper', 'Power Drill', 'First Aid Kit'],
        serials: ['BH-001', 'BH-002', 'BH-003', 'SH-101', 'SH-102', 'TC-001', 'TC-002', 'PD-201'],
        kitQuantity: 4
      }
    )
  } finally {
    rmSync(sample.directory, { recursive: true, force: true })
  }
})

test('generated sample hides import metadata from the workbook user', () => {
  const sample = generateSample()
  try {
    const workbook = readFile(sample.filePath)
    const metadataIndex = workbook.SheetNames.indexOf('_diginext_meta')
    assert.notEqual(metadataIndex, -1, 'the workbook must retain its import metadata')
    assert.equal(workbook.Workbook?.Sheets?.[metadataIndex]?.Hidden, 1)
    assert.equal(workbook.Workbook?.Sheets?.[0]?.Hidden, 0)
  } finally {
    rmSync(sample.directory, { recursive: true, force: true })
  }
})
