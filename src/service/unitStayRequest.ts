import type { UnitAssignmentInput } from '../shared/ipc'
import { RequestError } from './request'

export function readAssignmentInput(value: unknown): UnitAssignmentInput {
  const input = value as UnitAssignmentInput
  if (!input || typeof input !== 'object' || typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId) ||
      !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
      !(input.fromProjectId === null || Number.isSafeInteger(input.fromProjectId) && input.fromProjectId > 0) ||
      typeof input.eventDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate) ||
      !Number.isFinite(Date.parse(input.eventDate)) || new Date(input.eventDate).toISOString().slice(0, 10) !== input.eventDate ||
      !Number.isSafeInteger(input.eventOrder) || input.eventOrder < 1 || typeof input.reason !== 'string' ||
      !input.assignedBy || typeof input.assignedBy.name !== 'string' || !input.assignedBy.name.trim() ||
      !(input.assignedBy.kind === 'name' || input.assignedBy.kind === 'account' &&
        typeof input.assignedBy.accountId === 'string' && /^[a-f0-9-]{36}$/.test(input.assignedBy.accountId))) {
    throw new RequestError('Enter actual event date, positive event order and Assigned By with the current source and revision.')
  }
  return { requestId: input.requestId, expectedRevision: input.expectedRevision, fromProjectId: input.fromProjectId,
    eventDate: input.eventDate, eventOrder: input.eventOrder, reason: input.reason.trim(),
    assignedBy: input.assignedBy.kind === 'account' ? { kind: 'account', accountId: input.assignedBy.accountId, name: input.assignedBy.name.trim() } : { kind: 'name', name: input.assignedBy.name.trim() } }
}
