import type { IncomingMessage } from 'node:http'
import type { ItemUnitFilter, ItemUnitInput, MoveUnitsInput } from '../shared/ipc'
import { readJson, readQueryId, RequestError } from './request'

function id(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 }
function nullableId(value: unknown): value is number | null { return value === null || id(value) }
function nullableText(value: unknown): value is string | null { return value === null || typeof value === 'string' }
function photoRefs(value: unknown): value is string[] { return Array.isArray(value) && value.every((ref) => typeof ref === 'string') }

export async function readUnitInput(request: IncomingMessage): Promise<ItemUnitInput> {
  const value = await readJson(request)
  if (!value || typeof value !== 'object') throw new RequestError('Unit details are required.')
  const input = value as Record<string, unknown>
  if (!id(input.itemId) || !nullableText(input.serialId) || !nullableId(input.assignedProjectId) ||
      !nullableText(input.auditDate) || !nullableText(input.remarks) || !nullableText(input.photoEvidenceRef) ||
      (input.status !== 'Available' && input.status !== 'In Use' && input.status !== 'Retired-Damaged')) {
    throw new RequestError('Unit details must include a valid item, assignment, status and optional evidence details.')
  }
  const gallery = input.photoRefs
  if (gallery !== undefined && !photoRefs(gallery)) throw new RequestError('Unit photos must contain managed references.')
  return { itemId: input.itemId, serialId: input.serialId, assignedProjectId: input.assignedProjectId,
    auditDate: input.auditDate, remarks: input.remarks, photoEvidenceRef: input.photoEvidenceRef, status: input.status,
    ...(gallery === undefined ? {} : { photoRefs: gallery }) }
}

export async function readMoveInput(request: IncomingMessage): Promise<MoveUnitsInput> {
  const value = await readJson(request)
  if (!value || typeof value !== 'object') throw new RequestError('Assignment details are required.')
  const input = value as Record<string, unknown>
  if (!Array.isArray(input.unitIds) || !input.unitIds.every(id) || !nullableId(input.toProjectId) ||
      typeof input.date !== 'string' || !input.date.trim() || !nullableText(input.transferredBy) ||
      !nullableText(input.authorizedBy) || !nullableText(input.notes)) {
    throw new RequestError('Assignments require valid units, destination, date and handover details.')
  }
  return { unitIds: input.unitIds, toProjectId: input.toProjectId, date: input.date,
    transferredBy: input.transferredBy, authorizedBy: input.authorizedBy, notes: input.notes }
}

export function readUnitFilter(query: URLSearchParams): ItemUnitFilter {
  const filter: ItemUnitFilter = {}
  if (query.has('itemId')) filter.itemId = readQueryId(query.get('itemId'))
  if (query.has('projectId')) filter.projectId = query.get('projectId') === 'null' ? null : readQueryId(query.get('projectId'))
  if (query.has('serialSearch')) filter.serialSearch = query.get('serialSearch')!
  if (query.has('serialId')) filter.serialId = query.get('serialId')!
  if (query.has('status')) {
    const status = query.get('status')
    if (status !== 'Available' && status !== 'In Use' && status !== 'Retired-Damaged') throw new RequestError('Invalid unit status filter.')
    filter.status = status
  }
  return filter
}
