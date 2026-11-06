// Single source of truth for IPC channel names, imported by both the main
// process (registers handlers) and the preload (invokes them) so the two
// sides can't drift out of sync.
export const IPC_CHANNELS = {
  kitReviewersGet: 'kit-reviewers:get',
  kitReviewersSet: 'kit-reviewers:set',
  valuableChecklist: 'valuable:checklist',
  valuableMove: 'valuable:move',
  valuableRelease: 'valuable:release',
  valuableCorrect: 'valuable:correct',
  valuableList: 'valuable:list',
  valuableSet: 'valuable:set',
  authVerifySession: 'auth:verify-session',
  authClearSession: 'auth:clear-session',
  authIsAdmin: 'auth:is-admin',

  usersList: 'users:list',
  usersCreate: 'users:create',
  usersDelete: 'users:delete',
  usersSetPassword: 'users:set-password',
  usersSetDisabled: 'users:set-disabled',
  dbBackupNow: 'db:backup-now',
  dbListBackups: 'db:list-backups',
  dbRestoreBackup: 'db:restore-backup',

  projectsList: 'projects:list',
  projectsCreate: 'projects:create',
  projectsUpdate: 'projects:update',
  projectsSetStatus: 'projects:set-status',

  reminderAuthority: 'reminders:authority',
  reminderDesignation: 'reminders:designation',
  deadlinesHistory: 'deadlines:history',
  deadlinesSave: 'deadlines:save',
  billOriginalUpload: 'bill-original:upload',
  billOriginalOpen: 'bill-original:open',
  billOriginalRead: 'bill-original:read',
  maintenanceHistory: 'maintenance:history',
  maintenanceCreate: 'maintenance:create',
  maintenanceEdit: 'maintenance:edit',
  billContextHistory: 'bill-context:history',
  billContextSelect: 'bill-context:select',
  vehiclesList: 'vehicles:list',
  vehiclesCreate: 'vehicles:create',
  vehiclesGet: 'vehicles:get',
  vehiclesHistory: 'vehicles:history',
  vehiclesMove: 'vehicles:move',
  vehiclesCorrect: 'vehicles:correct',
  vehiclesByProject: 'vehicles:by-project',

  itemsList: 'items:list',
  itemsCreate: 'items:create',
  itemsUpdate: 'items:update',
  itemsDelete: 'items:delete',

  itemUnitsList: 'item-units:list',
  itemUnitsCreate: 'item-units:create',
  itemUnitsUpdate: 'item-units:update',
  itemUnitsDelete: 'item-units:delete',
  itemUnitsMove: 'item-units:move',
  itemUnitsHistory: 'item-units:history',
  itemUnitsCorrect: 'item-units:correct',
  itemUnitsByProject: 'item-units:by-project',

  dashboardRollup: 'dashboard:rollup',

  excelExportProject: 'excel:export-project',
  excelImportProject: 'excel:import-project',
  excelExportHandover: 'excel:export-handover',

  dialogOpenFile: 'dialog:open-file',

  photosImport: 'photos:import',
  photosRead: 'photos:read',

  transfersList: 'transfers:list',
  transfersByProject: 'transfers:by-project',

  handoversList: 'handovers:list',
  handoversByProject: 'handovers:by-project',
  handoversCreate: 'handovers:create',

  photoLogList: 'photo-log:list',
  photoLogCreate: 'photo-log:create',
  photoLogDelete: 'photo-log:delete',
  photoLogSetProject: 'photo-log:set-project'
} as const

// A user account managed through the Settings → User Management screen. These
// are real Supabase Auth users; the app authorizes anyone with a valid session,
// and any signed-in user can create / disable / remove them (the last remaining
// account is protected from deletion). `isAdmin` reflects whether the user's
// email is in ADMIN_EMAILS — informational only now that the gate is removed.
export interface AppUser {
  id: string
  email: string
  createdAt: string
  lastSignInAt: string | null
  isAdmin: boolean
  // Suspended via GoTrue ban — the account exists but cannot sign in until
  // re-enabled. A reversible alternative to deletion.
  disabled: boolean
}

export interface CreateUserInput {
  email: string
  password: string
}

// Legacy backup IPC metadata remains shared even though PostgreSQL backup
// handlers currently return empty results or report that restore is unsupported.
export interface BackupInfo {
  name: string
  path: string
  createdAt: string
}

// ----------------------------------------------------------------------------
// Domain types shared between main (repositories) and renderer (UI). All in
// camelCase regardless of the snake_case DB columns — the repositories do
// that translation, so the IPC boundary and the UI never see SQL column names.
// ----------------------------------------------------------------------------

export type ProjectStatus = 'active' | 'completed'
export interface ProjectStatusChangeInput { status: ProjectStatus; movement?: UnitMovementBatchInput }

export interface Project {
  id: number
  name: string
  location: string | null
  updatedBy: string | null
  lastUpdatedDate: string | null
  status: ProjectStatus
}

export interface ProjectInput {
  name: string
  location: string | null
  updatedBy: string | null
  lastUpdatedDate: string | null
}

export interface VehicleInput {
  registrationNumber: string
  vehicleType: string
  owner: string
}

export interface Vehicle extends VehicleInput {
  id: number
}

export interface Item {
  id: number
  category: string
  name: string
  initialStock: number
}

export interface ItemInput {
  category: string
  name: string
  initialStock: number
}

export type UnitStatus = 'In Use' | 'Available' | 'Retired-Damaged'

export interface ItemUnit {
  removedFromInventory: boolean
  movementRevision: number
  id: number
  itemId: number
  serialId: string | null
  assignedProjectId: number | null
  auditDate: string | null
  remarks: string | null
  status: UnitStatus
  // The "cover" photo — the first of `photoRefs`. Kept as its own field because
  // Excel export, the handover sheet, and the table/dashboard thumbnails only
  // need the one representative image.
  photoEvidenceRef: string | null
  // The unit's full photo gallery, cover first. Empty when the unit has no
  // photos. `photoEvidenceRef === photoRefs[0] ?? null` always holds.
  photoRefs: string[]
  // The project a unit was deployed to when it was retired/damaged. Null unless
  // status is 'Retired-Damaged' (and may be null for older write-offs that
  // predate the column). Lets the loss stay traceable to a site.
  retiredFromProjectId: number | null
}

export interface UnitAssignmentInput {
  requestId: string
  expectedRevision: number
  fromProjectId: number | null
  eventDate: string
  eventOrder: number
  assignedBy: AssignedBy
  reason: string
}

export interface UnitMovement extends Omit<UnitAssignmentInput, 'eventDate' | 'assignedBy'> {
  eventDate: string | null
  assignedBy: AssignedBy | null
  id: number
  toProjectId: number | null
  entryActor: string | null
  entryTime: string | null
}

export interface UnitProjectStay {
  projectId: number
  projectName: string
  arrival: UnitMovement
  departure: UnitMovement | null
  days: number | null
}

export interface UnitCorrectionInput {
  requestId: string
  expectedRevision: number
  movementId: number
  replacement: (Omit<UnitAssignmentInput, 'requestId' | 'expectedRevision'> & { toProjectId: number | null }) | null
  reason: string
}

export interface UnitCorrection extends UnitCorrectionInput {
  id: number
  entryActor: string
  entryTime: string
}

export interface UnitHistory {
  earlierHistoryUnknown: boolean
  originalMovements: UnitMovement[]
  corrections: UnitCorrection[]
  unit: ItemUnitWithDetails
  revision: number
  today: string
  movements: UnitMovement[]
  stays: UnitProjectStay[]
  totals: { projectId: number; projectName: string; knownDays: number; incomplete: boolean }[]
}

export interface ItemUnitInput {
  movement?: UnitAssignmentInput
  itemId: number
  serialId: string | null
  assignedProjectId: number | null
  auditDate: string | null
  remarks: string | null
  status: UnitStatus
  photoEvidenceRef: string | null
  // The full gallery to store, cover first. When provided, the repository
  // replaces the unit's gallery with exactly these refs and sets the cover to
  // the first one. When omitted (undefined), the gallery is left untouched and
  // only `photoEvidenceRef` drives the cover — this keeps non-UI callers
  // (import reconcile, handover edits) working without change.
  photoRefs?: string[]
}

// Moves a set of units to a single destination (a project, or null = back to
// the available pool) in ONE transaction: each unit's assignment + status is
// updated and a matching transfer-log row is written, all-or-nothing. Backs
// the "assign units", "bulk transfer out", and single-unit transfer flows so a
// mid-batch failure can't leave units half-moved with no audit record.
export interface UnitMovementBatchInput extends Omit<UnitAssignmentInput, 'expectedRevision' | 'fromProjectId'> {
  sources: { unitId: number; expectedRevision: number; fromProjectId: number | null }[]
}

/** Narrow website assignment; metadata is preserved from the locked current unit. */
export interface PhoneAssignmentInput {
  serialId: string
  toProjectId: number
  movement: UnitAssignmentInput
  optionalPhotoRef: string | null
}

export interface MoveUnitsInput {
  movement?: UnitMovementBatchInput
  unitIds: number[]
  toProjectId: number | null
  date: string
  transferredBy: string | null
  authorizedBy: string | null
  notes: string | null
}

export interface MoveUnitsResult {
  // Units actually moved (excludes retired units and no-op same-destination moves).
  movedCount: number
  // Retired/written-off units in the batch — silently left in place, never moved.
  skippedRetired: number
}

// A unit joined with its item and (if assigned) project names — what the
// Item Units table actually wants to show, without N+1 lookups in the UI.
export interface ItemUnitWithDetails extends ItemUnit {
  itemCategory: string
  itemName: string
  projectName: string | null
  retiredFromProjectName: string | null
}

// Internal service results preserve main-process photo cleanup until Ticket 06.
// References are opaque managed objects, never filesystem paths or credentials.
export interface ItemUnitSaveResult {
  unit: ItemUnitWithDetails
  removedPhotoRefs: string[]
}

export interface ItemUnitDeleteResult {
  removedPhotoRefs: string[]
}

export interface ItemUnitFilter {
  itemId?: number
  projectId?: number | null // null = filter to unassigned/available units
  status?: UnitStatus
  // Human search: trim outer whitespace, ignore case, match literal substrings.
  serialSearch?: string
  // Identity lookup: trim input edges, preserve case/punctuation; blank matches nothing.
  serialId?: string
}

// One row of the live "Main Inventory" rollup: an item type plus how many of
// its units currently sit in each project vs. unassigned ("available").
// `countsByProjectId` only contains entries for projects that actually hold
// at least one unit of this item — the renderer fills gaps with 0 when it
// pivots this into the per-project columns shown in `projects`.
export interface DashboardRow {
  itemId: number
  category: string
  name: string
  initialStock: number
  countsByProjectId: Record<number, number>
  available: number
  totalUnits: number
  // Units written off (status 'Retired-Damaged'). Tracked separately so the
  // "Available = stock − deployed" baseline can exclude gear that can never be
  // deployed again, rather than letting it masquerade as latent stock.
  retired: number
}

export interface DashboardRollup {
  projects: Pick<Project, 'id' | 'name'>[]
  rows: DashboardRow[]
}

// Result of "Export inventory sheet for [Project]" (see plan's Excel Export
// section). Always written straight to a fixed, user-visible folder rather
// than via a save-as picker — see the IPC handler for why — so this is just
// "where did it land", not a cancelable interaction.
export interface ExportProjectResult {
  filePath: string
}

// Result of attaching a photo to an item unit — `reference` is what gets
// stored in `item_units.photo_evidence_ref` and handed back to
// `photos:read` later to display it. Opaque to the renderer; it shouldn't
// assume anything about its shape beyond "pass it back to look the photo up".
export interface PhotoImportResult {
  reference: string
}

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024
export const PHOTO_MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp'
}

// Image content sent from trusted main; local filesystem paths never cross HTTP.
export interface PhotoUploadInput {
  extension: string
  dataBase64: string
}

export interface Transfer {
  id: number
  date: string
  itemId: number
  serialId: string | null
  qty: number
  fromProjectId: number | null
  toProjectId: number | null
  transferredBy: string | null
  authorizedBy: string | null
  notes: string | null
  status: string
}

export interface TransferInput {
  date: string
  itemId: number
  serialId: string | null
  qty: number
  fromProjectId: number | null
  toProjectId: number | null
  transferredBy: string | null
  authorizedBy: string | null
  notes: string | null
  status?: string
}

// Workbook HTTP carries original bytes and a display filename, never a local path.
export const MAX_WORKBOOK_BYTES = 64 * 1024 * 1024

export interface WorkbookFile {
  fileName: string
  dataBase64: string
}

export interface WorkbookImportInput extends WorkbookFile {
  movement?: UnitMovementBatchInput
  expectedProjectId?: number
  reconcileOnly?: boolean
}

export interface ProjectWorkbookInput {
  blank?: boolean
  existingDataBase64?: string
}

export interface ImportSummary {
  projectId: number
  projectName: string
  importedAt: string
  // True when the project did not exist and was created by this import.
  projectCreated: boolean
  // How many new item types (category + name pairs) were created.
  itemsCreated: number
  // Units that were new and did not exist anywhere in the DB.
  unitsAdded: number
  // Units that were already at this project and had their audit/remarks updated.
  unitsUpdated: number
  // Units previously at this project that are no longer in the sheet (flagged only, not deleted).
  unitsRemoved: number
  // Units that existed under a different project and were transferred here.
  transfersCreated: number
  // Rows in the sheet the (reconcile-only) import could NOT apply and left for
  // the operator to handle manually — no-serial items, unknown serials, or
  // serials that belong to another project.
  unitsSkipped: number
  details: ImportDetail[]
}

export interface ImportDetail {
  type: 'added' | 'removed' | 'transferred' | 'skipped'
  itemName: string
  serialId: string | null
  fromProject?: string
  toProject?: string
  notes?: string
}

// Per-unit follow-up action chosen during a project close-out handover. These
// string values are persisted in handover_items.action AND drive the unit
// mutations applied atomically inside createHandover — so both the renderer
// (which builds the dropdown) and the repository (which acts on them) MUST use
// these exact constants. Don't hardcode the strings on either side.
export const HANDOVER_ACTIONS = {
  return: 'Return to stock',
  retire: 'Retire / Dispose',
  transfer: 'Transfer to another project'
} as const

export type HandoverAction = (typeof HANDOVER_ACTIONS)[keyof typeof HANDOVER_ACTIONS]

export interface HandoverItem {
  id: number
  handoverId: number
  itemUnitId: number
  serialId: string | null
  itemName: string | null
  itemCategory: string | null
  condition: string | null
  action: string | null
  transferProjectId: number | null
  transferProjectName: string | null
}

export interface HandoverItemInput {
  itemUnitId: number
  condition: string | null
  action: string | null
  transferProjectId: number | null
  // Optional edits to the unit's serial / audit date / remarks made in the
  // handover table (e.g. to give a no-serial unit a serial, or to correct what
  // an imported sheet brought in). When provided, createHandover writes them
  // onto the unit. `undefined` = leave the unit's existing value untouched.
  serialId?: string | null
  auditDate?: string | null
  remarks?: string | null
}

export interface HandoverEvidence {
  state: 'captured' | 'legacy' | 'pending'
  unavailablePhotoRefs?: string[]
  capturedAt: string | null
  units: {
    unitId: number
    original: ItemUnitWithDetails | null
    recovered: ItemUnitWithDetails | null
    entered: { serialId: string | null; auditDate: string | null; remarks: string | null } | null
    // Legacy captures have no checklist facts. New kit checks retain their complete immutable record.
    checklistAnswers: KitCheck['answers'] | null
    kitCheck?: KitCheck | null
  }[]
  photoLog: PhotoLogEntry[]
}

export interface Handover {
  id: number
  projectId: number
  projectName: string | null
  handoverDate: string
  handedOverBy: string | null
  receivedBy: string | null
  notes: string | null
  signatureRef: string | null
  items: HandoverItem[]
  evidence?: HandoverEvidence
}

export interface HandoverInput {
  movement?: UnitMovementBatchInput
  projectId: number
  handoverDate: string
  handedOverBy: string | null
  receivedBy: string | null
  notes: string | null
  signatureRef: string | null
  items: HandoverItemInput[]
}

// A standalone photo entry not tied to a specific item unit — general
// documentation photos (e.g. tool kits, handover evidence) with a free-text
// label.
export interface PhotoLogEntry {
  id: number
  label: string
  photoEvidenceRef: string
  projectId: number | null
  projectName: string | null
  createdAt: string
}

export interface PhotoLogEntryInput {
  label: string
  photoEvidenceRef: string
  projectId: number | null
}

// Displayed kilometres are decimal text: preserve the entered reading without rounding.
export type AssignedBy = { kind: 'name'; name: string } | { kind: 'account'; accountId: string; name: string }
export interface VehicleMoveInput {
  requestId: string
  expectedRevision: number
  fromProjectId: number | null
  toProjectId: number | null
  eventDate: string | null
  eventOrder: number
  odometerKm: string
  assignedBy: AssignedBy
  reason: string
}
export interface VehicleMovement extends VehicleMoveInput {
  id: number
  entryActor: string
  entryTime: string
}
export interface VehicleStay {
  projectId: number
  projectName: string
  arrival: VehicleMovement
  departure: VehicleMovement | null
  days: number | null
}
export interface VehicleHistory {
  vehicle: Vehicle
  revision: number
  today: string
  currentProjectId: number | null
  currentProjectName: string | null
  originalMovements: VehicleMovement[]
  corrections: VehicleCorrection[]
  movements: VehicleMovement[]
  stays: VehicleStay[]
  totals: { projectId: number; projectName: string; knownDays: number; incomplete: boolean }[]
}

export interface VehicleCorrectionInput {
  requestId: string
  expectedRevision: number
  movementId: number
  replacement: Omit<VehicleMoveInput, 'requestId' | 'expectedRevision'> | null
  reason: string
}
export interface VehicleCorrection extends VehicleCorrectionInput {
  id: number
  entryActor: string
  entryTime: string
}

/** Invoice facts stay vehicle-owned; project context and attachments are later capabilities. */
export interface MaintenanceFacts {
  maintenanceDate: string
  description: string
  currency: 'SEK'
  invoiceTotal: string
}
export interface MaintenanceInput extends MaintenanceFacts { requestId: string }
export interface MaintenanceEditInput extends MaintenanceInput { expectedRevision: number; reason: string }
export interface MaintenanceEdit extends MaintenanceFacts { revision: number; reason: string; entryActor: string; entryTime: string }
export interface MaintenanceBill extends MaintenanceFacts {
  requestId: string
  original: MaintenanceFacts & { entryActor: string; entryTime: string }
  revision: number
  edits: MaintenanceEdit[]
  id: number
  vehicleId: number
  entryActor: string
  entryTime: string
}
export interface MaintenanceHistory {
  vehicleId: number
  bills: MaintenanceBill[]
  lifetimeTotal: string
  years: { year: string; total: string }[]
}


export type DeadlineFacts = { kind: 'insurance'; company: string; policyNumber: string; startDate: string; deadline: string; premium: string; currency: 'SEK' } | { kind: 'inspection'; deadline: string }
export interface DeadlineInput {
  requestId: string
  expectedRevision: number
  action: 'record' | 'complete' | 'correct'
  facts: DeadlineFacts
  completionDate: string | null
  reason: string
}
export interface DeadlineRecord {
  revision: number
  facts: DeadlineFacts
  action: DeadlineInput['action']
  completionDate: string | null
  reason: string
  entryActor: string
  actorIssuer: string
  actorSubject: string
  entryTime: string
}
export interface DeadlineHistory {
  vehicleId: number
  canMaintain: boolean
  today: string
  insurance: { records: DeadlineRecord[]; status: 'not-recorded' | 'not-started' | 'active' | 'expired'; daysRemaining: number | null }
  inspection: { records: DeadlineRecord[]; status: 'not-recorded' | 'due' | 'overdue'; daysRemaining: number | null }
}

export interface ReminderAuthorityState {
  configured: boolean
  canAppoint: boolean
  canMaintain: boolean
  revision: number
  maintainers: string[]
}
export interface ReminderDesignationInput {
  requestId: string
  expectedRevision: number
  subject: string
  active: boolean
}
export const BILL_ORIGINAL_MIME: Record<string, string> = { ...PHOTO_MIME_BY_EXTENSION, '.pdf': 'application/pdf' }
export interface BillOriginal { extension: string; sha256: string; byteLength: number; entryActor: string; entryTime: string }
export interface BillOriginalContent extends BillOriginal { dataBase64: string }
export interface BillContext {
  bill: MaintenanceBill
  status: 'MATCHED' | 'AMBIGUOUS' | 'UNKNOWN' | 'UNMATCHED' | 'UNRESOLVED'
  stayId: number | null
  candidates: VehicleStay[]
  revision: number
  events: BillContextEvent[]
}
export interface BillContextEvent {
  revision: number
  status: 'SELECTED' | 'UNRESOLVED'
  stay: VehicleStay
  billRevision: number
  movementRevision: number
  reason: string
  entryActor: string
  entryTime: string
}
export interface BillContextSelectionInput {
  requestId: string
  expectedBillRevision: number
  expectedMovementRevision: number
  expectedContextRevision: number
  stayId: number
  reason: string
}
export interface BillContextHistory {
  vehicleId: number
  movementRevision: number
  bills: BillContext[]
  stays: (VehicleStay & { bills: MaintenanceBill[]; total: string })[]
  projectTotals: { projectId: number; projectName: string; total: string }[]
}
export interface ValuableUnit { history: UnitHistory; valuable: boolean; checklist: KitChecklist; checklistVersions: KitChecklist[]; checks: KitCheck[]; holds: KitHold[]; releases: KitRelease[]; corrections: KitCorrection[] }
export interface ValuableDesignationInput { valuable: boolean; expectedRevision: number }

export interface ProviderPrincipal { issuer: string; subject: string }

export interface KitCapabilities { canAppoint: boolean; canReview: boolean; reviewers: ProviderPrincipal[] }
export interface KitReviewerInput { requestId: string; subject: string; designated: boolean; reason: string }

export type KitComponentStatus = 'present' | 'missing' | 'damaged' | 'unchecked'
export interface KitChecklist { version: number; components: string[] }
export interface KitChecklistInput { expectedVersion: number; components: string[] }
export interface KitCheckInput {
  checklistVersion: number
  photoRefs: string[]
  overviewConfirmed: boolean
  answers: { component: string; status: KitComponentStatus }[]
  exceptionReason: string | null
}
export interface KitMoveInput { movement: UnitAssignmentInput; toProjectId: number | null; check: KitCheckInput }
export interface KitCheck {
  requestId: string; unitId: number; movement: UnitAssignmentInput; toProjectId: number | null
  original: ItemUnitWithDetails; checklist: KitChecklist; photoRefs: string[]; overviewConfirmed: boolean
  answers: { component: string; status: KitComponentStatus }[]; missingFacts: string[]; problems: string[]
  submittedCheck?: KitCheckInput; unavailablePhotoRefs?: string[]; retiredPhotoRefs?: string[]
  complete: boolean; exception: { reason: string; actor: string; principal: ProviderPrincipal; entryTime: string } | null
  entryActor: string; entryPrincipal: ProviderPrincipal | null; entryTime: string
}
export interface KitHold { id: number; unitId: number; requestId: string; reasons: string[]; entryActor: string; entryTime: string }

export interface KitReleaseInput { requestId: string; holdId: number; expectedRevision: number; decision: 'restored' | 'as-is'; reason: string; condition: string; expectedCorrectionVersion?: number; restoration?: KitCheckInput | null }
export interface KitRelease extends KitReleaseInput { restorationChecklist: KitChecklist | null; checkRequestId: string; entryActor: string; entryPrincipal: ProviderPrincipal; entryTime: string }

export interface KitCorrectionInput { requestId: string; checkRequestId: string; expectedVersion: number; reason: string; condition: string; photoRefs: string[]; answers: { component: string; status: KitComponentStatus }[] }
export interface KitCorrection extends KitCorrectionInput { version: number; entryActor: string; entryPrincipal: ProviderPrincipal; entryTime: string }
