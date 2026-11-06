import type { KitReleaseInput, KitCorrectionInput } from '../shared/ipc'
import type { DeadlineHistory, DeadlineInput, ReminderAuthorityState, ReminderDesignationInput } from '../shared/ipc'
import type { KitChecklistInput, KitMoveInput } from '../shared/ipc'
import type { KitCapabilities, KitReviewerInput } from '../shared/ipc'
import type { ValuableUnit, ValuableDesignationInput } from '../shared/ipc'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import {
  AppUser,
  BackupInfo,
  BillOriginal, BillOriginalContent,
  BillContextSelectionInput, BillContextHistory, MaintenanceInput, MaintenanceHistory, MaintenanceEditInput,
  CreateUserInput,
  DashboardRollup,
  ExportProjectResult,
  Handover,
  HandoverInput,
  ImportSummary,
  IPC_CHANNELS,
  Item,
  ItemInput,
  ItemUnitFilter,
  ItemUnitInput,
  UnitHistory,
  UnitCorrectionInput,
  ItemUnitWithDetails,
  MoveUnitsInput,
  MoveUnitsResult,
  PhotoImportResult,
  PhotoLogEntry,
  PhotoLogEntryInput,
  Project,
  ProjectInput,
  ProjectStatus,
  UnitMovementBatchInput,
  Transfer,
  Vehicle,
  VehicleInput, VehicleHistory, VehicleMoveInput, VehicleCorrectionInput
} from '../shared/ipc'

// Extended by later milestones with typed IPC calls (item/project CRUD, Excel
// export/import) — keeps the renderer free of direct Node/Electron access.
const api = {
  kitReviewers: {
    get: (): Promise<KitCapabilities> => ipcRenderer.invoke(IPC_CHANNELS.kitReviewersGet),
    set: (input: KitReviewerInput): Promise<KitCapabilities> => ipcRenderer.invoke(IPC_CHANNELS.kitReviewersSet, input)
  },
  valuable: {
    correct: (id: number, input: KitCorrectionInput): Promise<ValuableUnit> => ipcRenderer.invoke(IPC_CHANNELS.valuableCorrect, id, input),
    release: (id: number, input: KitReleaseInput): Promise<ValuableUnit> => ipcRenderer.invoke(IPC_CHANNELS.valuableRelease, id, input),
    checklist: (id: number, input: KitChecklistInput): Promise<ValuableUnit> => ipcRenderer.invoke(IPC_CHANNELS.valuableChecklist, id, input),
    move: (id: number, input: KitMoveInput): Promise<ValuableUnit> => ipcRenderer.invoke(IPC_CHANNELS.valuableMove, id, input),
    list: (): Promise<ValuableUnit[]> => ipcRenderer.invoke(IPC_CHANNELS.valuableList),
    set: (id: number, input: ValuableDesignationInput): Promise<ValuableUnit> => ipcRenderer.invoke(IPC_CHANNELS.valuableSet, id, input)
  },
  auth: {
    verifySession: (token: string): Promise<boolean> =>
      ipcRenderer.invoke(IPC_CHANNELS.authVerifySession, token),
    clearSession: (): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.authClearSession)
  },
  users: {
    list: (token: string): Promise<AppUser[]> => ipcRenderer.invoke(IPC_CHANNELS.usersList, token),
    create: (token: string, input: CreateUserInput): Promise<AppUser> =>
      ipcRenderer.invoke(IPC_CHANNELS.usersCreate, token, input),
    delete: (token: string, id: string): Promise<void> =>
      ipcRenderer.invoke(IPC_CHANNELS.usersDelete, token, id),
    setPassword: (token: string, id: string, password: string): Promise<AppUser> =>
      ipcRenderer.invoke(IPC_CHANNELS.usersSetPassword, token, id, password),
    setDisabled: (token: string, id: string, disabled: boolean): Promise<AppUser> =>
      ipcRenderer.invoke(IPC_CHANNELS.usersSetDisabled, token, id, disabled)
  },
  db: {
    // Triggers an on-demand backup (kept indefinitely, unlike the pruned
    // automatic ones taken at launch) — backs the future "Backup now" button.
    backupNow: (): Promise<BackupInfo | null> => ipcRenderer.invoke(IPC_CHANNELS.dbBackupNow),
    listBackups: (): Promise<BackupInfo[]> => ipcRenderer.invoke(IPC_CHANNELS.dbListBackups),
    // Overwrites the live database with the chosen backup's contents — the
    // future "Restore from backup" UI should confirm with the user first,
    // since this discards any changes made since that backup was taken.
    restoreBackup: (backupPath: string): Promise<void> =>
      ipcRenderer.invoke(IPC_CHANNELS.dbRestoreBackup, backupPath)
  },
  projects: {
    list: (): Promise<Project[]> => ipcRenderer.invoke(IPC_CHANNELS.projectsList),
    create: (input: ProjectInput): Promise<Project> =>
      ipcRenderer.invoke(IPC_CHANNELS.projectsCreate, input),
    update: (id: number, input: ProjectInput): Promise<Project> =>
      ipcRenderer.invoke(IPC_CHANNELS.projectsUpdate, id, input),
    // No delete — see projects repository: archiving (status -> 'completed')
    // is the only supported lifecycle transition besides editing.
    setStatus: (id: number, status: ProjectStatus, movement?: UnitMovementBatchInput): Promise<Project> =>
      ipcRenderer.invoke(IPC_CHANNELS.projectsSetStatus, id, status, movement)
  },
  reminders: {
    authority: (): Promise<ReminderAuthorityState> => ipcRenderer.invoke(IPC_CHANNELS.reminderAuthority),
    designate: (input: ReminderDesignationInput): Promise<ReminderAuthorityState> => ipcRenderer.invoke(IPC_CHANNELS.reminderDesignation, input)
  },
  deadlines: {
    history: (id: number): Promise<DeadlineHistory> => ipcRenderer.invoke(IPC_CHANNELS.deadlinesHistory, id),
    save: (id: number, input: DeadlineInput): Promise<DeadlineHistory> => ipcRenderer.invoke(IPC_CHANNELS.deadlinesSave, id, input)
  },
  billOriginals: {
    open: (v: number, b: number): Promise<BillOriginal | null> => ipcRenderer.invoke(IPC_CHANNELS.billOriginalOpen, v, b),
    upload: (v: number, b: number, source: string): Promise<BillOriginal> => ipcRenderer.invoke(IPC_CHANNELS.billOriginalUpload, v, b, source),
    read: (v: number, b: number): Promise<BillOriginalContent | null> => ipcRenderer.invoke(IPC_CHANNELS.billOriginalRead, v, b)
  },
  maintenance: {
    selectContext: (id: number, billId: number, input: BillContextSelectionInput): Promise<BillContextHistory> => ipcRenderer.invoke(IPC_CHANNELS.billContextSelect, id, billId, input),
    context: (id: number): Promise<BillContextHistory> => ipcRenderer.invoke(IPC_CHANNELS.billContextHistory, id),
    edit: (id: number, billId: number, input: MaintenanceEditInput): Promise<MaintenanceHistory> => ipcRenderer.invoke(IPC_CHANNELS.maintenanceEdit, id, billId, input),
    history: (id: number): Promise<MaintenanceHistory> => ipcRenderer.invoke(IPC_CHANNELS.maintenanceHistory, id),
    create: (id: number, input: MaintenanceInput): Promise<MaintenanceHistory> => ipcRenderer.invoke(IPC_CHANNELS.maintenanceCreate, id, input)
  },
  vehicles: {
    correct: (id: number, input: VehicleCorrectionInput): Promise<VehicleHistory> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesCorrect, id, input),
    history: (id: number): Promise<VehicleHistory> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesHistory, id),
    move: (id: number, input: VehicleMoveInput): Promise<VehicleHistory> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesMove, id, input),
    byProject: (id: number): Promise<VehicleHistory[]> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesByProject, id),
    list: (): Promise<Vehicle[]> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesList),
    create: (input: VehicleInput): Promise<Vehicle> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesCreate, input),
    get: (id: number): Promise<Vehicle> => ipcRenderer.invoke(IPC_CHANNELS.vehiclesGet, id)
  },
  items: {
    list: (): Promise<Item[]> => ipcRenderer.invoke(IPC_CHANNELS.itemsList),
    create: (input: ItemInput): Promise<Item> => ipcRenderer.invoke(IPC_CHANNELS.itemsCreate, input),
    update: (id: number, input: ItemInput): Promise<Item> =>
      ipcRenderer.invoke(IPC_CHANNELS.itemsUpdate, id, input),
    delete: (id: number): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.itemsDelete, id)
  },
  itemUnits: {
    correct: (id: number, input: UnitCorrectionInput): Promise<UnitHistory> => ipcRenderer.invoke(IPC_CHANNELS.itemUnitsCorrect, id, input),
    history: (id: number): Promise<UnitHistory> => ipcRenderer.invoke(IPC_CHANNELS.itemUnitsHistory, id),
    byProject: (id: number): Promise<UnitHistory[]> => ipcRenderer.invoke(IPC_CHANNELS.itemUnitsByProject, id),
    list: (filter?: ItemUnitFilter): Promise<ItemUnitWithDetails[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.itemUnitsList, filter),
    create: (input: ItemUnitInput): Promise<ItemUnitWithDetails> =>
      ipcRenderer.invoke(IPC_CHANNELS.itemUnitsCreate, input),
    update: (id: number, input: ItemUnitInput): Promise<ItemUnitWithDetails> =>
      ipcRenderer.invoke(IPC_CHANNELS.itemUnitsUpdate, id, input),
    delete: (id: number): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.itemUnitsDelete, id),
    // Atomic batch move (assign / transfer-out / return-to-pool) — updates each
    // unit's assignment + status and writes transfer-log rows in one transaction.
    move: (input: MoveUnitsInput): Promise<MoveUnitsResult> =>
      ipcRenderer.invoke(IPC_CHANNELS.itemUnitsMove, input)
  },
  dashboard: {
    rollup: (): Promise<DashboardRollup> => ipcRenderer.invoke(IPC_CHANNELS.dashboardRollup)
  },
  excel: {
    exportProject: (projectId: number, blank?: boolean): Promise<ExportProjectResult> =>
      ipcRenderer.invoke(IPC_CHANNELS.excelExportProject, projectId, blank),
    importProject: (
      filePath: string,
      expectedProjectId?: number,
      reconcileOnly?: boolean,
      movement?: UnitMovementBatchInput
    ): Promise<ImportSummary | null> =>
      ipcRenderer.invoke(IPC_CHANNELS.excelImportProject, filePath, expectedProjectId, reconcileOnly, movement),
    exportHandover: (handoverId: number): Promise<ExportProjectResult> =>
      ipcRenderer.invoke(IPC_CHANNELS.excelExportHandover, handoverId)
  },
  dialog: {
    openFile: (): Promise<string | null> => ipcRenderer.invoke(IPC_CHANNELS.dialogOpenFile)
  },
  transfers: {
    list: (): Promise<Transfer[]> => ipcRenderer.invoke(IPC_CHANNELS.transfersList),
    byProject: (projectId: number): Promise<Transfer[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.transfersByProject, projectId)
  },
  handovers: {
    list: (): Promise<Handover[]> => ipcRenderer.invoke(IPC_CHANNELS.handoversList),
    byProject: (projectId: number): Promise<Handover[]> =>
      ipcRenderer.invoke(IPC_CHANNELS.handoversByProject, projectId),
    create: (input: HandoverInput): Promise<Handover> =>
      ipcRenderer.invoke(IPC_CHANNELS.handoversCreate, input)
  },
  photos: {
    // webUtils is the supported path bridge for a dropped or browsed File.
    pathForFile: (file: File): string => webUtils.getPathForFile(file),
    // Copies the dropped file into the app's managed photo store and returns
    // the reference to save on the unit (`photo_evidence_ref`).
    import: (sourcePath: string): Promise<PhotoImportResult> =>
      ipcRenderer.invoke(IPC_CHANNELS.photosImport, sourcePath),
    // Reads a managed photo back as a `data:` URL for inline <img> display —
    // resolves to null for refs that aren't photos we manage (including the
    // old free-text values some seeded units carry).
    read: (reference: string): Promise<string | null> =>
      ipcRenderer.invoke(IPC_CHANNELS.photosRead, reference)
  },
  photoLog: {
    list: (): Promise<PhotoLogEntry[]> => ipcRenderer.invoke(IPC_CHANNELS.photoLogList),
    create: (input: PhotoLogEntryInput): Promise<PhotoLogEntry> =>
      ipcRenderer.invoke(IPC_CHANNELS.photoLogCreate, input),
    delete: (id: number): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.photoLogDelete, id),
    setProject: (id: number, projectId: number | null): Promise<PhotoLogEntry> =>
      ipcRenderer.invoke(IPC_CHANNELS.photoLogSetProject, id, projectId)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
