import { MAX_WORKBOOK_BYTES, type ImportSummary, type ProjectWorkbookInput, type WorkbookImportInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'

export async function importWorkbook(token: string, input: WorkbookImportInput): Promise<ImportSummary | null> {
  const value = await requestInventory(token, '/v1/workbooks/import', 'POST', input)
  if (value === null) return null
  if (!value || typeof value !== 'object') throw new Error('Inventory service returned an invalid import summary. Try again.')
  const summary = value as Record<string, unknown>
  if (typeof summary.projectId !== 'number' || !Number.isSafeInteger(summary.projectId) || summary.projectId <= 0 ||
      typeof summary.projectName !== 'string' || typeof summary.importedAt !== 'string' || typeof summary.projectCreated !== 'boolean' ||
      !['itemsCreated', 'unitsAdded', 'unitsUpdated', 'unitsRemoved', 'transfersCreated', 'unitsSkipped'].every((key) =>
        typeof summary[key] === 'number' && Number.isSafeInteger(summary[key]) && Number(summary[key]) >= 0) ||
      !Array.isArray(summary.details) || !summary.details.every((detail) => detail && typeof detail === 'object' &&
        ['added', 'removed', 'transferred', 'skipped'].includes(detail.type) && typeof detail.itemName === 'string' &&
        (detail.serialId === null || typeof detail.serialId === 'string') &&
        ['fromProject', 'toProject', 'notes'].every((key) => detail[key] === undefined || typeof detail[key] === 'string'))) {
    throw new Error('Inventory service returned an invalid import summary. Try again.')
  }
  return value as ImportSummary
}

function readExportedWorkbook(value: unknown, expectedFileName: string): Buffer {
  if (!value || typeof value !== 'object' || !('fileName' in value) || value.fileName !== expectedFileName ||
      typeof value.fileName !== 'string' || /[/\\\u0000-\u001f]/.test(value.fileName) || !('dataBase64' in value) ||
      typeof value.dataBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.dataBase64)) {
    throw new Error('Inventory service returned an invalid exported workbook. Try again.')
  }
  const bytes = Buffer.from(value.dataBase64, 'base64')
  if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES || bytes.toString('base64') !== value.dataBase64 ||
      !bytes.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))) throw new Error('Inventory service returned an invalid exported workbook. Try again.')
  return bytes
}

export async function exportProjectWorkbook(token: string, projectId: number, expectedFileName: string, input: ProjectWorkbookInput): Promise<Buffer> {
  return readExportedWorkbook(await requestInventory(token, `/v1/workbooks/projects/${encodeURIComponent(String(projectId))}`, 'POST', input), expectedFileName)
}

export async function exportHandoverWorkbook(token: string, handoverId: number, expectedFileName: string): Promise<Buffer> {
  return readExportedWorkbook(await requestInventory(token, `/v1/workbooks/handovers/${encodeURIComponent(String(handoverId))}`, 'POST', {}), expectedFileName)
}
