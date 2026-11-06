import { releaseKitHold, appendKitCorrection } from '../service/valuableClient'
import type { KitReleaseInput, KitCorrectionInput } from '../../shared/ipc'
import type { DeadlineInput, ReminderDesignationInput } from '../../shared/ipc'
import { deadlineHistory, saveDeadline, reminderAuthority, designateReminderMaintainer } from '../service/deadlineClient'
import { openBillOriginal } from '../photos/billOriginalViewer'
import { readBillOriginal, uploadBillOriginal } from '../service/billOriginalClient'
import type { KitChecklistInput, KitMoveInput } from '../../shared/ipc'
import { setKitChecklist, moveValuableUnit } from '../service/valuableClient'
import type { KitReviewerInput } from '../../shared/ipc'
import { getKitReviewers, setKitReviewer } from '../service/valuableClient'
import { listValuableUnits, setValuableUnit } from '../service/valuableClient'
import type { ValuableDesignationInput } from '../../shared/ipc'
import { app, dialog, ipcMain } from 'electron'
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { DesktopSessions } from '../auth/desktopSessions'
import { listUsers, createUser, deleteUser, setUserPassword, setUserDisabled } from '../service/userClient'
import { IPC_CHANNELS } from '../../shared/ipc'
import type {
  BillContextSelectionInput, MaintenanceInput, MaintenanceEditInput,
  CreateUserInput,
  ExportProjectResult,
  HandoverInput,
  ItemInput,
  ItemUnitFilter,
  ItemUnitInput,
  UnitCorrectionInput,
  MoveUnitsInput,
  PhotoImportResult,
  PhotoLogEntryInput,
  ProjectInput,
  ProjectStatus,
  UnitMovementBatchInput,
  VehicleInput, VehicleMoveInput, VehicleCorrectionInput
} from '../../shared/ipc'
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
import { unitHistory, projectUnitHistory, correctUnitHistory } from '../service/unitStayClient'
import { selectBillContext, billContextHistory, maintenanceHistory, createMaintenance, editMaintenance } from '../service/maintenanceClient'
import { vehicleHistory, moveVehicle, correctVehicle, projectVehicles } from '../service/vehicleStayClient'
import { listVehicles, createVehicle, getVehicle } from '../service/vehicleClient'
import { listHandovers as listServiceHandovers, createHandover as createServiceHandover } from '../service/handoverClient'
import { exportFileName } from '../excel/exportProjectSheet'
import { handoverExportFileName } from '../excel/exportHandoverSheet'
import { readWorkbookFile } from '../excel/workbookFile'
import { exportHandoverWorkbook, exportProjectWorkbook, importWorkbook } from '../service/workbookClient'
import { readPhotoUpload } from '../photos/photoStore'
import { cleanupPhoto, fetchPhoto, uploadPhoto, listPhotoLog as listServicePhotoLog, createPhotoLogEntry as createServicePhotoLog,
  deletePhotoLogEntry as deleteServicePhotoLog, setPhotoLogProject as setServicePhotoLogProject } from '../service/photoClient'

const EXPORT_DIR_NAME = 'Diginext Inventory Exports'

function exportDirectory(): string {
  return join(app.getPath('documents'), EXPORT_DIR_NAME)
}

export function registerDataHandlers(sessions: DesktopSessions): void {
  const handleProtected = (channel: string, listener: (context: { accessToken: string }, ...args: any[]) => unknown): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      const accessToken = await sessions.requireSession(event)
      return listener({ accessToken }, ...args)
    })
  }
  ipcMain.handle(IPC_CHANNELS.authVerifySession, (event, token: string) => sessions.verify(event, token))
  ipcMain.handle(IPC_CHANNELS.authClearSession, (event) => sessions.clear(event))

  // Legacy token parameters stay compatible; authorization uses the verified window binding.
  handleProtected(IPC_CHANNELS.usersList, ({ accessToken }, _token: string) => listUsers(accessToken))
  handleProtected(IPC_CHANNELS.usersCreate, ({ accessToken }, _token: string, input: CreateUserInput) => createUser(accessToken, input))
  handleProtected(IPC_CHANNELS.usersDelete, ({ accessToken }, _token: string, id: string) => deleteUser(accessToken, id))
  handleProtected(IPC_CHANNELS.usersSetPassword, ({ accessToken }, _token: string, id: string, password: string) => setUserPassword(accessToken, id, password))
  handleProtected(IPC_CHANNELS.usersSetDisabled, ({ accessToken }, _token: string, id: string, disabled: boolean) => setUserDisabled(accessToken, id, disabled))
  handleProtected(IPC_CHANNELS.dbBackupNow, () => null)
  handleProtected(IPC_CHANNELS.dbListBackups, () => [])
  handleProtected(IPC_CHANNELS.dbRestoreBackup, () => { throw new Error('Backup restore not supported for Supabase — use Supabase dashboard') })

  handleProtected(IPC_CHANNELS.projectsList, ({ accessToken }) => listServiceProjects(accessToken))
  handleProtected(IPC_CHANNELS.projectsCreate, ({ accessToken }, input: ProjectInput) => createServiceProject(accessToken, input))
  handleProtected(IPC_CHANNELS.projectsUpdate, ({ accessToken }, id: number, input: ProjectInput) =>
    updateServiceProject(accessToken, id, input)
  )
  handleProtected(IPC_CHANNELS.projectsSetStatus, ({ accessToken }, id: number, status: ProjectStatus, movement?: UnitMovementBatchInput) =>
    setServiceProjectStatus(accessToken, id, status, movement)
  )

  handleProtected(IPC_CHANNELS.reminderAuthority, ({ accessToken }) => reminderAuthority(accessToken))
  handleProtected(IPC_CHANNELS.reminderDesignation, ({ accessToken }, input: ReminderDesignationInput) => designateReminderMaintainer(accessToken, input))
  handleProtected(IPC_CHANNELS.deadlinesHistory, ({ accessToken }, id: number) => deadlineHistory(accessToken, id))
  handleProtected(IPC_CHANNELS.deadlinesSave, ({ accessToken }, id: number, input: DeadlineInput) => saveDeadline(accessToken, id, input))
  handleProtected(IPC_CHANNELS.billOriginalOpen, ({ accessToken }, v: number, b: number) => openBillOriginal(accessToken, v, b))
  handleProtected(IPC_CHANNELS.billOriginalRead, ({ accessToken }, v: number, b: number) => readBillOriginal(accessToken, v, b))
  handleProtected(IPC_CHANNELS.billOriginalUpload, ({ accessToken }, v: number, b: number, source: string) => uploadBillOriginal(accessToken, v, b, source))
  handleProtected(IPC_CHANNELS.billContextSelect, ({ accessToken }, id: number, billId: number, input: BillContextSelectionInput) => selectBillContext(accessToken, id, billId, input))
  handleProtected(IPC_CHANNELS.billContextHistory, ({ accessToken }, id: number) => billContextHistory(accessToken, id))
  handleProtected(IPC_CHANNELS.maintenanceHistory, ({ accessToken }, id: number) => maintenanceHistory(accessToken, id))
  handleProtected(IPC_CHANNELS.maintenanceEdit, ({ accessToken }, id: number, billId: number, input: MaintenanceEditInput) => editMaintenance(accessToken, id, billId, input))
  handleProtected(IPC_CHANNELS.maintenanceCreate, ({ accessToken }, id: number, input: MaintenanceInput) => createMaintenance(accessToken, id, input))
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

  handleProtected(IPC_CHANNELS.kitReviewersGet, ({ accessToken }) => getKitReviewers(accessToken))
  handleProtected(IPC_CHANNELS.kitReviewersSet, ({ accessToken }, input: KitReviewerInput) => setKitReviewer(accessToken, input))
  handleProtected(IPC_CHANNELS.valuableChecklist, ({ accessToken }, id: number, input: KitChecklistInput) => setKitChecklist(accessToken, id, input))
  handleProtected(IPC_CHANNELS.valuableCorrect, ({ accessToken }, id: number, input: KitCorrectionInput) => appendKitCorrection(accessToken, id, input))
  handleProtected(IPC_CHANNELS.valuableRelease, ({ accessToken }, id: number, input: KitReleaseInput) => releaseKitHold(accessToken, id, input))
  handleProtected(IPC_CHANNELS.valuableMove, ({ accessToken }, id: number, input: KitMoveInput) => moveValuableUnit(accessToken, id, input))
  handleProtected(IPC_CHANNELS.valuableList, ({ accessToken }) => listValuableUnits(accessToken))
  handleProtected(IPC_CHANNELS.valuableSet, ({ accessToken }, id: number, input: ValuableDesignationInput) => setValuableUnit(accessToken, id, input))
  handleProtected(IPC_CHANNELS.itemUnitsCorrect, ({ accessToken }, id: number, input: UnitCorrectionInput) => correctUnitHistory(accessToken, id, input))
  handleProtected(IPC_CHANNELS.itemUnitsHistory, ({ accessToken }, id: number) => unitHistory(accessToken, id))
  handleProtected(IPC_CHANNELS.itemUnitsByProject, ({ accessToken }, id: number) => projectUnitHistory(accessToken, id))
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
      const project = (await listServiceProjects(accessToken)).find((entry) => entry.id === projectId)
      if (!project) throw new Error(`Project ${projectId} not found`)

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
        const existingDataBase64 = appendToExisting && existsSync(target) ? readWorkbookFile(target).dataBase64 : undefined
        const bytes = await exportProjectWorkbook(accessToken, projectId, baseName, { blank, existingDataBase64 })
        writeFileSync(target, bytes)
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
    ({ accessToken }, filePath: string, expectedProjectId?: number, reconcileOnly?: boolean, movement?: UnitMovementBatchInput) => {
      return importWorkbook(accessToken, { ...readWorkbookFile(filePath), expectedProjectId, reconcileOnly, movement })
    }
  )

  handleProtected(
    IPC_CHANNELS.excelExportHandover,
    async ({ accessToken }, handoverId: number): Promise<ExportProjectResult> => {
      const handover = (await listServiceHandovers(accessToken)).find((entry) => entry.id === handoverId)
      if (!handover) throw new Error(`Handover ${handoverId} not found`)

      const dir = exportDirectory()
      mkdirSync(dir, { recursive: true })

      const filePath = join(dir, handoverExportFileName(handover))
      const bytes = await exportHandoverWorkbook(accessToken, handoverId, handoverExportFileName(handover))
      try {
        writeFileSync(filePath, bytes)
        return { filePath }
      } catch (err) {
        // File open in Excel → locked (EBUSY). Write a timestamped copy instead.
        if ((err as NodeJS.ErrnoException).code !== 'EBUSY') throw err
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
        const altPath = join(dir, handoverExportFileName(handover).replace(/\.xlsx$/, ` (${stamp}).xlsx`))
        writeFileSync(altPath, bytes)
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

  handleProtected(IPC_CHANNELS.handoversList, ({ accessToken }) => listServiceHandovers(accessToken))
  handleProtected(IPC_CHANNELS.handoversByProject, ({ accessToken }, projectId: number) =>
    listServiceHandovers(accessToken, projectId)
  )
  handleProtected(IPC_CHANNELS.handoversCreate, ({ accessToken }, input: HandoverInput) =>
    createServiceHandover(accessToken, input)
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
