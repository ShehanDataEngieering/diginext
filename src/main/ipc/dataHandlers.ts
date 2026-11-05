import { app, dialog, ipcMain } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import ExcelJS from 'exceljs'
import type { DesktopSessions } from '../auth/desktopSessions'
import { listUsers, createUser, deleteUser, setUserPassword, setUserDisabled } from '../auth/userManagement'
import { IPC_CHANNELS } from '../../shared/ipc'
import type {
  DatabaseAdapter
} from '../db/adapter'
import type {
  CreateUserInput,
  ExportProjectResult,
  HandoverInput,
  ItemInput,
  ItemUnitFilter,
  ItemUnitInput,
  MoveUnitsInput,
  PhotoImportResult,
  PhotoLogEntryInput,
  ProjectInput,
  ProjectStatus,
  VehicleInput, VehicleMoveInput, VehicleCorrectionInput
} from '../../shared/ipc'
import { getProjectById } from '../db/repositories/projects'
import { listItems } from '../db/repositories/items'
import { listItemUnits } from '../db/repositories/itemUnits'
import {
  fetchDashboard,
  createItem as createServiceItem,
  listItems as listServiceItems,
  updateItem as updateServiceItem,
  deleteItem as deleteServiceItem,
  createProject as createServiceProject,
  listProjects as listServiceProjects,
  updateProject as updateServiceProject,
  setProjectStatus as setServiceProjectStatus,
  createItemUnit as createServiceUnit,
  listItemUnits as listServiceUnits,
  updateItemUnit as updateServiceUnit,
  deleteItemUnit as deleteServiceUnit,
  moveItemUnits as moveServiceUnits,
  listTransfers as listServiceTransfers
} from '../service/inventoryClient'
import { vehicleHistory, moveVehicle, correctVehicle, projectVehicles } from '../service/vehicleStayClient'
import { listVehicles, createVehicle, getVehicle } from '../service/vehicleClient'
import { listHandovers, getHandoversByProject, createHandover, getHandoverById } from '../db/repositories/handovers'
import { listPhotoLog } from '../db/repositories/photoLog'
import { buildProjectInventoryWorkbook, exportFileName } from '../excel/exportProjectSheet'
import { buildHandoverWorkbook, handoverExportFileName, type HandoverUnitData } from '../excel/exportHandoverSheet'
import { importAndReconcile } from '../excel/importAndReconcile'
import { readPhotoUpload } from '../photos/photoStore'
import { cleanupPhoto, fetchPhoto, fetchPhotoBuffer, uploadPhoto, listPhotoLog as listServicePhotoLog, createPhotoLogEntry as createServicePhotoLog,
  deletePhotoLogEntry as deleteServicePhotoLog, setPhotoLogProject as setServicePhotoLogProject } from '../service/photoClient'

const EXPORT_DIR_NAME = 'Diginext Inventory Exports'

function exportDirectory(): string {
  return join(app.getPath('documents'), EXPORT_DIR_NAME)
}

export function registerDataHandlers(db: DatabaseAdapter, sessions: DesktopSessions): void {
  const handleProtected = (channel: string, listener: (context: { accessToken: string }, ...args: any[]) => unknown): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      const accessToken = await sessions.requireSession(event)
      return listener({ accessToken }, ...args)
    })
  }
  ipcMain.handle(IPC_CHANNELS.authVerifySession, (event, token: string) => sessions.verify(event, token))
  ipcMain.handle(IPC_CHANNELS.authClearSession, (event) => sessions.clear(event))

  // Legacy token parameters stay compatible; authorization uses the verified window binding.
  handleProtected(IPC_CHANNELS.usersList, (_event, _token: string) => listUsers())
  handleProtected(IPC_CHANNELS.usersCreate, (_event, _token: string, input: CreateUserInput) => createUser(input.email, input.password))
  handleProtected(IPC_CHANNELS.usersDelete, (_event, _token: string, id: string) => deleteUser(id))
  handleProtected(IPC_CHANNELS.usersSetPassword, (_event, _token: string, id: string, password: string) => setUserPassword(id, password))
  handleProtected(IPC_CHANNELS.usersSetDisabled, (_event, _token: string, id: string, disabled: boolean) => setUserDisabled(id, disabled))
  handleProtected(IPC_CHANNELS.dbBackupNow, () => null)
  handleProtected(IPC_CHANNELS.dbListBackups, () => [])
  handleProtected(IPC_CHANNELS.dbRestoreBackup, () => { throw new Error('Backup restore not supported for Supabase — use Supabase dashboard') })

  handleProtected(IPC_CHANNELS.projectsList, ({ accessToken }) => listServiceProjects(accessToken))
  handleProtected(IPC_CHANNELS.projectsCreate, ({ accessToken }, input: ProjectInput) => createServiceProject(accessToken, input))
  handleProtected(IPC_CHANNELS.projectsUpdate, ({ accessToken }, id: number, input: ProjectInput) =>
    updateServiceProject(accessToken, id, input)
  )
  handleProtected(IPC_CHANNELS.projectsSetStatus, ({ accessToken }, id: number, status: ProjectStatus) =>
    setServiceProjectStatus(accessToken, id, status)
  )

  handleProtected(IPC_CHANNELS.vehiclesHistory, ({ accessToken }, id: number) => vehicleHistory(accessToken, id))
  handleProtected(IPC_CHANNELS.vehiclesCorrect, ({ accessToken }, id: number, input: VehicleCorrectionInput) => correctVehicle(accessToken, id, input))
  handleProtected(IPC_CHANNELS.vehiclesMove, ({ accessToken }, id: number, input: VehicleMoveInput) => moveVehicle(accessToken, id, input))
  handleProtected(IPC_CHANNELS.vehiclesByProject, ({ accessToken }, id: number) => projectVehicles(accessToken, id))
  handleProtected(IPC_CHANNELS.vehiclesList, ({ accessToken }) => listVehicles(accessToken))
  handleProtected(IPC_CHANNELS.vehiclesCreate, ({ accessToken }, input: VehicleInput) => createVehicle(accessToken, input))
  handleProtected(IPC_CHANNELS.vehiclesGet, ({ accessToken }, id: number) => getVehicle(accessToken, id))

  handleProtected(IPC_CHANNELS.itemsList, ({ accessToken }) => listServiceItems(accessToken))
  handleProtected(IPC_CHANNELS.itemsCreate, ({ accessToken }, input: ItemInput) => createServiceItem(accessToken, input))
  handleProtected(IPC_CHANNELS.itemsUpdate, ({ accessToken }, id: number, input: ItemInput) =>
    updateServiceItem(accessToken, id, input)
  )
  handleProtected(IPC_CHANNELS.itemsDelete, ({ accessToken }, id: number) => deleteServiceItem(accessToken, id))

  handleProtected(IPC_CHANNELS.itemUnitsList, ({ accessToken }, filter?: ItemUnitFilter) =>
    listServiceUnits(accessToken, filter)
  )
  handleProtected(IPC_CHANNELS.itemUnitsCreate, ({ accessToken }, input: ItemUnitInput) =>
    createServiceUnit(accessToken, input)
  )
  handleProtected(IPC_CHANNELS.itemUnitsUpdate, async ({ accessToken }, id: number, input: ItemUnitInput) => {
    const { unit, removedPhotoRefs } = await updateServiceUnit(accessToken, id, input)
    for (const ref of removedPhotoRefs) await cleanupPhoto(accessToken, ref)
    return unit
  })
  handleProtected(IPC_CHANNELS.itemUnitsDelete, async ({ accessToken }, id: number) => {
    const { removedPhotoRefs } = await deleteServiceUnit(accessToken, id)
    for (const ref of removedPhotoRefs) await cleanupPhoto(accessToken, ref)
  })
  handleProtected(IPC_CHANNELS.itemUnitsMove, ({ accessToken }, input: MoveUnitsInput) => moveServiceUnits(accessToken, input))

  handleProtected(IPC_CHANNELS.dashboardRollup, ({ accessToken }) => fetchDashboard(accessToken))

  handleProtected(IPC_CHANNELS.photosImport, async ({ accessToken }, sourcePath: string): Promise<PhotoImportResult> => {
    return uploadPhoto(accessToken, readPhotoUpload(sourcePath))
  })
  handleProtected(IPC_CHANNELS.photosRead, async ({ accessToken }, reference: string): Promise<string | null> => {
    return fetchPhoto(accessToken, reference)
  })

  handleProtected(
    IPC_CHANNELS.excelExportProject,
    async ({ accessToken }, projectId: number, blank = false): Promise<ExportProjectResult> => {
      const project = await getProjectById(db, projectId)
      if (!project) throw new Error(`Project ${projectId} not found`)

      const items = await listItems(db)
      const units = await listItemUnits(db, { projectId })
      const photoLog = (await listPhotoLog(db)).filter((e) => e.projectId === projectId)

      const dir = exportDirectory()
      mkdirSync(dir, { recursive: true })

      // The filled sheet appends a dated snapshot to a stable per-project file;
      // the blank marking template is a standalone one-off with its own name.
      const baseName = blank
        ? exportFileName(project).replace(/\.xlsx$/, ' - blank template.xlsx')
        : exportFileName(project)

      // Writes the workbook to `target`. When appendToExisting is set and the
      // file is already there, it's read back first so re-exports accumulate a
      // new dated sheet in the same workbook (filled sheet only).
      const writeExport = async (target: string, appendToExisting: boolean): Promise<void> => {
        let existingWorkbook: ExcelJS.Workbook | undefined
        if (appendToExisting && existsSync(target)) {
          existingWorkbook = new ExcelJS.Workbook()
          await existingWorkbook.xlsx.readFile(target)
        }
        const workbook = await buildProjectInventoryWorkbook((ref) => fetchPhotoBuffer(accessToken, ref), project, items, units, photoLog, existingWorkbook, blank)
        await workbook.xlsx.writeFile(target)
      }

      const filePath = join(dir, baseName)
      try {
        await writeExport(filePath, !blank)
        return { filePath }
      } catch (err) {
        // The standard file is open in Excel → Windows locks it (EBUSY), so we
        // can neither read it to append nor overwrite it. Write a fresh
        // timestamped copy instead so the export still succeeds.
        if ((err as NodeJS.ErrnoException).code !== 'EBUSY') throw err
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
        const altPath = join(dir, baseName.replace(/\.xlsx$/, ` (${stamp}).xlsx`))
        await writeExport(altPath, false)
        return { filePath: altPath }
      }
    }
  )

  handleProtected(
    IPC_CHANNELS.excelImportProject,
    (_event, filePath: string, expectedProjectId?: number, reconcileOnly?: boolean) => {
      return importAndReconcile(db, filePath, expectedProjectId, reconcileOnly)
    }
  )

  handleProtected(
    IPC_CHANNELS.excelExportHandover,
    async ({ accessToken }, handoverId: number): Promise<ExportProjectResult> => {
      const handover = await getHandoverById(db, handoverId)
      if (!handover) throw new Error(`Handover ${handoverId} not found`)

      const units = handover.projectId
        ? await listItemUnits(db, { projectId: handover.projectId })
        : []
      const unitPhotoMap = new Map<number, HandoverUnitData>()
      for (const u of units) {
        unitPhotoMap.set(u.id, {
          photoRef: u.photoEvidenceRef ?? null,
          auditDate: u.auditDate ?? null,
          remarks: u.remarks ?? null
        })
      }

      const photoLog = handover.projectId
        ? (await listPhotoLog(db)).filter((e) => e.projectId === handover.projectId)
        : []

      const dir = exportDirectory()
      mkdirSync(dir, { recursive: true })

      const workbook = await buildHandoverWorkbook((ref) => fetchPhotoBuffer(accessToken, ref), handover, unitPhotoMap, photoLog)
      const filePath = join(dir, handoverExportFileName(handover))
      try {
        await workbook.xlsx.writeFile(filePath)
        return { filePath }
      } catch (err) {
        // File open in Excel → locked (EBUSY). Write a timestamped copy instead.
        if ((err as NodeJS.ErrnoException).code !== 'EBUSY') throw err
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
        const altPath = join(dir, handoverExportFileName(handover).replace(/\.xlsx$/, ` (${stamp}).xlsx`))
        await workbook.xlsx.writeFile(altPath)
        return { filePath: altPath }
      }
    }
  )

  handleProtected(IPC_CHANNELS.dialogOpenFile, async (): Promise<string | null> => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select inventory sheet',
      filters: [{ name: 'Excel files', extensions: ['xlsx', 'xls'] }],
      properties: ['openFile']
    })
    return canceled || filePaths.length === 0 ? null : filePaths[0]
  })

  handleProtected(IPC_CHANNELS.transfersList, ({ accessToken }) => listServiceTransfers(accessToken))
  handleProtected(IPC_CHANNELS.transfersByProject, ({ accessToken }, projectId: number) =>
    listServiceTransfers(accessToken, projectId)
  )

  handleProtected(IPC_CHANNELS.handoversList, () => listHandovers(db))
  handleProtected(IPC_CHANNELS.handoversByProject, (_event, projectId: number) =>
    getHandoversByProject(db, projectId)
  )
  handleProtected(IPC_CHANNELS.handoversCreate, (_event, input: HandoverInput) =>
    createHandover(db, input)
  )

  handleProtected(IPC_CHANNELS.photoLogList, ({ accessToken }) => listServicePhotoLog(accessToken))
  handleProtected(IPC_CHANNELS.photoLogCreate, ({ accessToken }, input: PhotoLogEntryInput) =>
    createServicePhotoLog(accessToken, input)
  )
  handleProtected(IPC_CHANNELS.photoLogDelete, ({ accessToken }, id: number) => deleteServicePhotoLog(accessToken, id))
  handleProtected(
    IPC_CHANNELS.photoLogSetProject,
    ({ accessToken }, id: number, projectId: number | null) => setServicePhotoLogProject(accessToken, id, projectId)
  )
}
