import type { KitReleaseInput, KitCorrectionInput } from '../shared/ipc'
import type { DeadlineHistory, DeadlineInput, ReminderAuthorityState, ReminderDesignationInput } from '../shared/ipc'
import type { KitChecklistInput, KitMoveInput } from '../shared/ipc'
import type { KitCapabilities, KitReviewerInput } from '../shared/ipc'
import type { ValuableUnit, ValuableDesignationInput } from '../shared/ipc'
import type {
  BillOriginal, BillOriginalContent,
  BillContextSelectionInput, BillContextHistory, MaintenanceInput, MaintenanceHistory, MaintenanceEditInput,
  AppUser,
  BackupInfo,
  CreateUserInput,
  DashboardRollup,
  ExportProjectResult,
  Handover,
  HandoverInput,
  ImportSummary,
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

interface Api {
  kitReviewers: { get: () => Promise<KitCapabilities>; set: (input: KitReviewerInput) => Promise<KitCapabilities> }
  valuable: { correct: (id: number, input: KitCorrectionInput) => Promise<ValuableUnit>; release: (id: number, input: KitReleaseInput) => Promise<ValuableUnit>; checklist: (id: number, input: KitChecklistInput) => Promise<ValuableUnit>; move: (id: number, input: KitMoveInput) => Promise<ValuableUnit>; list: () => Promise<ValuableUnit[]>; set: (id: number, input: ValuableDesignationInput) => Promise<ValuableUnit> }
  auth: {
    verifySession: (token: string) => Promise<boolean>
    clearSession: () => Promise<void>
  }
  users: {
    list: (token: string) => Promise<AppUser[]>
    create: (token: string, input: CreateUserInput) => Promise<AppUser>
    delete: (token: string, id: string) => Promise<void>
    setPassword: (token: string, id: string, password: string) => Promise<AppUser>
    setDisabled: (token: string, id: string, disabled: boolean) => Promise<AppUser>
  }
  db: {
    backupNow: () => Promise<BackupInfo | null>
    listBackups: () => Promise<BackupInfo[]>
    restoreBackup: (backupPath: string) => Promise<void>
  }
  projects: {
    list: () => Promise<Project[]>
    create: (input: ProjectInput) => Promise<Project>
    update: (id: number, input: ProjectInput) => Promise<Project>
    setStatus: (id: number, status: ProjectStatus, movement?: UnitMovementBatchInput) => Promise<Project>
  }
  reminders: {
    authority(): Promise<ReminderAuthorityState>
    designate(input: ReminderDesignationInput): Promise<ReminderAuthorityState>
  }
  deadlines: {
    history(id: number): Promise<DeadlineHistory>
    save(id: number, input: DeadlineInput): Promise<DeadlineHistory>
  }
  billOriginals: {
    open: (v: number, b: number) => Promise<BillOriginal | null>
    upload: (v: number, b: number, source: string) => Promise<BillOriginal>
    read: (v: number, b: number) => Promise<BillOriginalContent | null>
  }
  maintenance: {
    selectContext: (id: number, billId: number, input: BillContextSelectionInput) => Promise<BillContextHistory>
    context: (id: number) => Promise<BillContextHistory>
    edit: (id: number, billId: number, input: MaintenanceEditInput) => Promise<MaintenanceHistory>
    history: (id: number) => Promise<MaintenanceHistory>
    create: (id: number, input: MaintenanceInput) => Promise<MaintenanceHistory>
  }
  vehicles: {
    correct: (id: number, input: VehicleCorrectionInput) => Promise<VehicleHistory>
    history: (id: number) => Promise<VehicleHistory>
    move: (id: number, input: VehicleMoveInput) => Promise<VehicleHistory>
    byProject: (id: number) => Promise<VehicleHistory[]>
    list: () => Promise<Vehicle[]>
    create: (input: VehicleInput) => Promise<Vehicle>
    get: (id: number) => Promise<Vehicle>
  }
  items: {
    list: () => Promise<Item[]>
    create: (input: ItemInput) => Promise<Item>
    update: (id: number, input: ItemInput) => Promise<Item>
    delete: (id: number) => Promise<void>
  }
  itemUnits: {
    correct: (id: number, input: UnitCorrectionInput) => Promise<UnitHistory>
    history: (id: number) => Promise<UnitHistory>
    byProject: (id: number) => Promise<UnitHistory[]>
    list: (filter?: ItemUnitFilter) => Promise<ItemUnitWithDetails[]>
    create: (input: ItemUnitInput) => Promise<ItemUnitWithDetails>
    update: (id: number, input: ItemUnitInput) => Promise<ItemUnitWithDetails>
    delete: (id: number) => Promise<void>
    move: (input: MoveUnitsInput) => Promise<MoveUnitsResult>
  }
  dashboard: {
    rollup: () => Promise<DashboardRollup>
  }
  excel: {
    exportProject: (projectId: number, blank?: boolean) => Promise<ExportProjectResult>
    importProject: (
      filePath: string,
      expectedProjectId?: number,
      reconcileOnly?: boolean,
      movement?: UnitMovementBatchInput
    ) => Promise<ImportSummary | null>
    exportHandover: (handoverId: number) => Promise<ExportProjectResult>
  }
  dialog: {
    openFile: () => Promise<string | null>
  }
  transfers: {
    list: () => Promise<Transfer[]>
    byProject: (projectId: number) => Promise<Transfer[]>
  }
  handovers: {
    list: () => Promise<Handover[]>
    byProject: (projectId: number) => Promise<Handover[]>
    create: (input: HandoverInput) => Promise<Handover>
  }
  photos: {
    pathForFile: (file: File) => string
    import: (sourcePath: string) => Promise<PhotoImportResult>
    read: (reference: string) => Promise<string | null>
  }
  photoLog: {
    list: () => Promise<PhotoLogEntry[]>
    create: (input: PhotoLogEntryInput) => Promise<PhotoLogEntry>
    delete: (id: number) => Promise<void>
    setProject: (id: number, projectId: number | null) => Promise<PhotoLogEntry>
  }
}

declare global {
  interface Window {
    api: Api
  }
}
