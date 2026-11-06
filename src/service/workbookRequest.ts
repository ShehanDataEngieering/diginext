import type { IncomingMessage } from 'node:http'
import { MAX_WORKBOOK_BYTES, type ProjectWorkbookInput, type WorkbookImportInput } from '../shared/ipc'
import { readMovementBatch } from './unitRequest'
import { readJson, RequestError } from './request'

export async function readWorkbookImport(request: IncomingMessage): Promise<WorkbookImportInput> {
  const value = await readJson(request, 96 * 1024 * 1024)
  if (!value || typeof value !== 'object' || !('fileName' in value) || typeof value.fileName !== 'string' ||
      value.fileName.length > 255 || !/\.(xlsx|xls)$/i.test(value.fileName) || /[/\\\u0000-\u001f]/.test(value.fileName) ||
      !('dataBase64' in value) || typeof value.dataBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.dataBase64)) {
    throw new RequestError('Send a workbook filename and valid workbook content.')
  }
  const bytes = Buffer.from(value.dataBase64, 'base64')
  if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES) throw new RequestError('Choose a workbook up to 64 MB.', 413)
  if (bytes.toString('base64') !== value.dataBase64) throw new RequestError('Workbook content is invalid.')
  const expectedProjectId = 'expectedProjectId' in value ? value.expectedProjectId : undefined
  const reconcileOnly = 'reconcileOnly' in value ? value.reconcileOnly : undefined
  if ((expectedProjectId !== undefined && (typeof expectedProjectId !== 'number' || !Number.isSafeInteger(expectedProjectId) || expectedProjectId <= 0)) ||
      (reconcileOnly !== undefined && typeof reconcileOnly !== 'boolean')) throw new RequestError('Choose valid workbook import options.')
  if (reconcileOnly && expectedProjectId === undefined) throw new RequestError('Choose the project before annotating its workbook.')
  return { fileName: value.fileName, dataBase64: value.dataBase64, expectedProjectId, reconcileOnly,
    ...(!('movement' in value) || value.movement === undefined ? {} : { movement: readMovementBatch(value.movement) }) }
}

export async function readProjectWorkbookInput(request: IncomingMessage): Promise<ProjectWorkbookInput> {
  const value = await readJson(request, 96 * 1024 * 1024)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Send valid workbook export options.')
  const input = value as Record<string, unknown>
  if ((input.blank !== undefined && typeof input.blank !== 'boolean') ||
      (input.existingDataBase64 !== undefined && (typeof input.existingDataBase64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.existingDataBase64)))) {
    throw new RequestError('Send valid workbook export options.')
  }
  if (input.blank === true && input.existingDataBase64 !== undefined) throw new RequestError('A blank template cannot append populated history.')
  if (typeof input.existingDataBase64 === 'string') {
    const bytes = Buffer.from(input.existingDataBase64, 'base64')
    if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES) throw new RequestError('Choose a workbook up to 64 MB.', 413)
    if (bytes.toString('base64') !== input.existingDataBase64) throw new RequestError('Existing workbook content is invalid.')
  }
  return { blank: input.blank === true, existingDataBase64: input.existingDataBase64 as string | undefined }
}
