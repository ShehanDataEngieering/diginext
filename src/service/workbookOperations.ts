import { appendKitReviewExport } from './kitReviewExport'
import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import ExcelJS from 'exceljs'
import { importAndReconcile, WorkbookProjectMismatchError, WorkbookMovementRequiredError } from '../main/excel/importAndReconcile'
import { WorkbookReadError } from '../main/excel/parseImportedSheet'
import { buildProjectInventoryWorkbook, exportFileName } from '../main/excel/exportProjectSheet'
import { buildHandoverWorkbook, handoverExportFileName, type HandoverUnitData } from '../main/excel/exportHandoverSheet'
import { getProjectById } from '../main/db/repositories/projects'
import { listItems } from '../main/db/repositories/items'
import { getItemUnitById, listItemUnits } from '../main/db/repositories/itemUnits'
import { listPhotoLog } from '../main/db/repositories/photoLog'
import { getHandoverById } from '../main/db/repositories/handovers'
import type { WorkbookPhotoReader } from '../main/photos/photoBuffer'
import { MAX_WORKBOOK_BYTES, type AssignedBy, type WorkbookFile } from '../shared/ipc'
import { appendUnitMovement, assertUnitSource, resolveUnitPerson } from './unitStayOperations'
import { unitOperation } from './unitOperation'
import type { UserManagementConfig } from './userManagement'
import type { ServiceOperation } from './operation'
import type { PhotoStore } from './photoStore'
import { readJson, readQueryId, RequestError } from './request'
import { readProjectWorkbookInput, readWorkbookImport } from './workbookRequest'

function workbookPhotoReader(photos?: PhotoStore): WorkbookPhotoReader {
  return async (reference) => {
    if (!photos) throw new Error('Photo storage is not configured.')
    const data = await photos.read(reference)
    if (!data) return null
    // Retain the existing ExcelJS format mapping; this slice qualifies PNG media.
    const extension = data.startsWith('data:image/png;') ? 'png' : data.startsWith('data:image/gif;') ? 'gif' : 'jpeg'
    return { buffer: Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'), extension }
  }
}

async function workbookResult(workbook: ExcelJS.Workbook, fileName: string): Promise<WorkbookFile> {
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer())
  if (bytes.length > MAX_WORKBOOK_BYTES) throw new RequestError('The exported workbook exceeds the 64 MB limit.', 413)
  return { fileName, dataBase64: bytes.toString('base64') }
}

export async function resolveWorkbookOperation(request: IncomingMessage, photos?: PhotoStore, provider?: UserManagementConfig, now: () => number = Date.now): Promise<ServiceOperation | null> {
  const path = request.url?.split('?')[0] ?? '/'
  if (request.method === 'POST' && path === '/v1/workbooks/import') {
    return { kind: 'workbooks.import', successStatus: 200, execute: async (db, actor) => {
      // Authorize before buffering or parsing a potentially large workbook.
      const input = await readWorkbookImport(request)
      try {
        const batch = input.movement
        const execute = (tx: import('../main/db/adapter').DatabaseAdapter, person?: AssignedBy) => importAndReconcile(tx, input.fileName, input.expectedProjectId, input.reconcileOnly, Buffer.from(input.dataBase64, 'base64'), batch && !input.reconcileOnly ? {
          eventDate: batch.eventDate,
          sources: batch.sources,
          verify: async (operationTx, id) => {
            const source = batch.sources.find((s) => s.unitId === id)
            const unit = await getItemUnitById(operationTx, id)
            if (!source || !unit || unit.removedFromInventory) throw new RequestError('Unit changed. Refresh current assignments before importing.', 409)
            assertUnitSource(unit, source)
          },
          record: async (operationTx, id, target, initial = false) => {
            const source = initial ? { expectedRevision: 0, fromProjectId: null } : batch.sources.find((s) => s.unitId === id)
            if (!source) throw new RequestError('Unit changed. Refresh current assignments before importing.', 409)
            await appendUnitMovement(operationTx, id, target, { ...batch, ...source }, actor, person, now, initial)
          }
        } : undefined)
        return batch && !input.reconcileOnly ? await unitOperation(db, 'workbooks.import', batch.requestId,
          { ...input, dataBase64: createHash('sha256').update(input.dataBase64).digest('hex') }, execute,
          { prepare: () => resolveUnitPerson(batch.assignedBy, provider) }) : await db.transaction(execute)
      } catch (error) {
        if (error instanceof WorkbookMovementRequiredError) throw new RequestError(error.message)
        if (error instanceof WorkbookReadError) throw new RequestError(error.message)
        if (error instanceof WorkbookProjectMismatchError) {
          throw new RequestError('This workbook does not match the selected project. Choose the matching workbook and try again.', 409)
        }
        throw error
      }
    } }
  }
  const project = /^\/v1\/workbooks\/projects\/([1-9]\d*)$/.exec(path)
  if (request.method === 'POST' && project) {
    const id = readQueryId(project[1])
    return { kind: 'workbooks.project', successStatus: 200, execute: async (db) => {
      const input = await readProjectWorkbookInput(request)
      const saved = await getProjectById(db, id)
      if (!saved) throw new RequestError('Project not found. Refresh the project list and try again.', 404)
      let existing: ExcelJS.Workbook | undefined
      if (input.existingDataBase64 !== undefined) {
        existing = new ExcelJS.Workbook()
        try {
          const bytes = Buffer.from(input.existingDataBase64, 'base64')
          await existing.xlsx.load(bytes as unknown as Parameters<typeof existing.xlsx.load>[0])
        } catch { throw new RequestError('The existing exported workbook could not be read. Check the file and try again.') }
      }
      const items = await listItems(db)
      const units = await listItemUnits(db, { projectId: id })
      const photoLog = (await listPhotoLog(db)).filter((entry) => entry.projectId === id)
      const workbook = await buildProjectInventoryWorkbook(workbookPhotoReader(photos), saved, items, units, photoLog, existing, input.blank)
      const fileName = input.blank ? exportFileName(saved).replace(/\.xlsx$/, ' - blank template.xlsx') : exportFileName(saved)
      return workbookResult(workbook, fileName)
    } }
  }
  const handover = /^\/v1\/workbooks\/handovers\/([1-9]\d*)$/.exec(path)
  if (request.method === 'POST' && handover) {
    const id = readQueryId(handover[1])
    return { kind: 'workbooks.handover', successStatus: 200, execute: async (db) => {
      const input = await readJson(request, 1024 * 1024)
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) throw new RequestError('Send empty handover export options.')
      const saved = await getHandoverById(db, id)
      if (!saved) throw new RequestError('Handover not found. Refresh the records and try again.', 404)
      const unitData = new Map<number, HandoverUnitData>()
      for (const entry of saved.evidence?.units ?? []) {
        const unit = entry.original ?? entry.recovered
        if (unit) unitData.set(entry.unitId, { photoRef: unit.photoEvidenceRef, photoRefs: unit.photoRefs,
          auditDate: unit.auditDate, remarks: unit.remarks })
      }
      const reader = workbookPhotoReader(photos)
      const workbook = await buildHandoverWorkbook(async (reference) => {
        const photo = await reader(reference)
        if (!photo && saved.evidence?.state === 'captured') throw new RequestError('Completed handover photo is unavailable. Try again shortly.', 503)
        return photo
      }, saved, unitData, saved.evidence?.photoLog ?? [])
      await appendKitReviewExport(db, workbook, saved, reader)
      return workbookResult(workbook, handoverExportFileName(saved))
    } }
  }
  return null
}
