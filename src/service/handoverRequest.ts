import type { IncomingMessage } from 'node:http'
import { HANDOVER_ACTIONS, type HandoverInput, type HandoverItemInput } from '../shared/ipc'
import { readMovementBatch } from './unitRequest'
import { readJson, RequestError } from './request'

function id(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 }
function nullableText(value: unknown): value is string | null { return value === null || typeof value === 'string' }
function nullableId(value: unknown): value is number | null { return value === null || id(value) }

function readItem(value: unknown): HandoverItemInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Choose valid handover units and actions.')
  const item = value as Record<string, unknown>
  if (!id(item.itemUnitId) || !nullableText(item.condition) || typeof item.action !== 'string' ||
      !(Object.values(HANDOVER_ACTIONS) as string[]).includes(item.action) || !nullableId(item.transferProjectId) ||
      (item.action === HANDOVER_ACTIONS.transfer && item.transferProjectId === null) ||
      !['serialId', 'auditDate', 'remarks'].every((key) => item[key] === undefined || nullableText(item[key]))) {
    throw new RequestError('Choose valid handover units, actions and transfer destinations.')
  }
  return { itemUnitId: item.itemUnitId, condition: item.condition, action: item.action, transferProjectId: item.transferProjectId,
    serialId: item.serialId as string | null | undefined, auditDate: item.auditDate as string | null | undefined,
    remarks: item.remarks as string | null | undefined }
}

export async function readHandoverInput(request: IncomingMessage): Promise<HandoverInput> {
  const value = await readJson(request, 1024 * 1024)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Send valid handover details.')
  const input = value as Record<string, unknown>
  if (!id(input.projectId) || typeof input.handoverDate !== 'string' || !input.handoverDate.trim() ||
      !nullableText(input.handedOverBy) || !nullableText(input.receivedBy) || !nullableText(input.notes) ||
      !nullableText(input.signatureRef) || !Array.isArray(input.items)) throw new RequestError('Send valid handover details.')
  return { projectId: input.projectId, handoverDate: input.handoverDate, handedOverBy: input.handedOverBy,
    receivedBy: input.receivedBy, notes: input.notes, signatureRef: input.signatureRef, items: input.items.map(readItem),
    ...(input.movement === undefined ? {} : { movement: readMovementBatch(input.movement) }) }
}
