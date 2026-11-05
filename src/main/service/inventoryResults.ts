import type { DashboardRollup, Item, ItemUnitDeleteResult, ItemUnitWithDetails, Project, Transfer } from '../../shared/ipc'

function number(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) }
function nullableNumber(value: unknown): value is number | null { return value === null || number(value) }
function nullableText(value: unknown): value is string | null { return value === null || typeof value === 'string' }

export function isDashboard(value: unknown): value is DashboardRollup {
  if (!value || typeof value !== 'object') return false
  const { projects, rows } = value as Record<string, unknown>
  return Array.isArray(projects) && projects.every((project) => project && number(project.id) && typeof project.name === 'string') &&
    Array.isArray(rows) && rows.every((row) => row && number(row.itemId) && typeof row.category === 'string' && typeof row.name === 'string' &&
      number(row.initialStock) && number(row.available) && number(row.totalUnits) && number(row.retired) &&
      row.countsByProjectId && typeof row.countsByProjectId === 'object' && !Array.isArray(row.countsByProjectId) &&
      Object.values(row.countsByProjectId).every(number))
}

export function readItem(item: unknown): Item {
  if (!item || typeof item !== 'object' || !('id' in item) || typeof item.id !== 'number' || !Number.isFinite(item.id) ||
      !('category' in item) || typeof item.category !== 'string' || !('name' in item) || typeof item.name !== 'string' ||
      !('initialStock' in item) || typeof item.initialStock !== 'number' || !Number.isFinite(item.initialStock)) {
    throw new Error('Inventory service returned an invalid item. Try again or contact support.')
  }
  return { id: item.id, category: item.category, name: item.name, initialStock: item.initialStock }
}

export function readProject(value: unknown): Project {
  if (!value || typeof value !== 'object') throw new Error('Inventory service returned invalid project details.')
  const project = value as Record<string, unknown>
  if (typeof project.id !== 'number' || !Number.isFinite(project.id) || typeof project.name !== 'string' ||
      !nullableText(project.location) || !nullableText(project.updatedBy) || !nullableText(project.lastUpdatedDate) ||
      (project.status !== 'active' && project.status !== 'completed')) throw new Error('Inventory service returned invalid project details.')
  return { id: project.id, name: project.name, location: project.location, updatedBy: project.updatedBy, lastUpdatedDate: project.lastUpdatedDate, status: project.status }
}

export function readUnit(value: unknown): ItemUnitWithDetails {
  if (!value || typeof value !== 'object') throw new Error('Inventory service returned invalid unit details.')
  const unit = value as Record<string, unknown>
  if (typeof unit.removedFromInventory !== 'boolean' || !Number.isSafeInteger(unit.movementRevision) || Number(unit.movementRevision) < 0 || !number(unit.id) || !number(unit.itemId) || !nullableText(unit.serialId) || !nullableNumber(unit.assignedProjectId) ||
      !nullableText(unit.auditDate) || !nullableText(unit.remarks) || !nullableText(unit.photoEvidenceRef) ||
      !nullableNumber(unit.retiredFromProjectId) || !nullableText(unit.retiredFromProjectName) || !nullableText(unit.projectName) ||
      typeof unit.itemCategory !== 'string' || typeof unit.itemName !== 'string' || !Array.isArray(unit.photoRefs) ||
      !unit.photoRefs.every((ref) => typeof ref === 'string') || (unit.status !== 'Available' && unit.status !== 'In Use' && unit.status !== 'Retired-Damaged')) {
    throw new Error('Inventory service returned invalid unit details.')
  }
  return { id: unit.id, movementRevision: Number(unit.movementRevision), removedFromInventory: unit.removedFromInventory, itemId: unit.itemId, serialId: unit.serialId, assignedProjectId: unit.assignedProjectId,
    auditDate: unit.auditDate, remarks: unit.remarks, photoEvidenceRef: unit.photoEvidenceRef, photoRefs: unit.photoRefs,
    retiredFromProjectId: unit.retiredFromProjectId, retiredFromProjectName: unit.retiredFromProjectName,
    projectName: unit.projectName, itemCategory: unit.itemCategory, itemName: unit.itemName, status: unit.status }
}

export function readPhotoRemovals(value: unknown): ItemUnitDeleteResult {
  if (!value || typeof value !== 'object' || !('removedPhotoRefs' in value) || !Array.isArray(value.removedPhotoRefs) ||
      !value.removedPhotoRefs.every((ref) => typeof ref === 'string')) throw new Error('Inventory service did not confirm the unit operation.')
  return { removedPhotoRefs: value.removedPhotoRefs }
}

export function readTransfer(value: unknown): Transfer {
  if (!value || typeof value !== 'object') throw new Error('Inventory service returned invalid movement history.')
  const transfer = value as Record<string, unknown>
  if (!number(transfer.id) || typeof transfer.date !== 'string' || !number(transfer.itemId) || !nullableText(transfer.serialId) ||
      !number(transfer.qty) || !nullableNumber(transfer.fromProjectId) || !nullableNumber(transfer.toProjectId) ||
      !nullableText(transfer.transferredBy) || !nullableText(transfer.authorizedBy) || !nullableText(transfer.notes) || typeof transfer.status !== 'string') {
    throw new Error('Inventory service returned invalid movement history.')
  }
  return { id: transfer.id, date: transfer.date, itemId: transfer.itemId, serialId: transfer.serialId, qty: transfer.qty,
    fromProjectId: transfer.fromProjectId, toProjectId: transfer.toProjectId, transferredBy: transfer.transferredBy,
    authorizedBy: transfer.authorizedBy, notes: transfer.notes, status: transfer.status }
}
