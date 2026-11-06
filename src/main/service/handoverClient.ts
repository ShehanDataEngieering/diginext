import type { Handover, HandoverInput, HandoverItem } from '../../shared/ipc'
import { readUnit } from './inventoryResults'
import { requestInventory } from './inventoryClient'

const INVALID = 'Inventory service returned an invalid handover record. Refresh and try again.'
function id(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 }
function nullableText(value: unknown): value is string | null { return value === null || typeof value === 'string' }
function nullableId(value: unknown): value is number | null { return value === null || id(value) }

function readItem(value: unknown, handoverId: number): HandoverItem {
  if (!value || typeof value !== 'object') throw new Error(INVALID)
  const item = value as Record<string, unknown>
  if (!id(item.id) || item.handoverId !== handoverId || !id(item.itemUnitId) || !nullableText(item.serialId) ||
      !nullableText(item.itemName) || !nullableText(item.itemCategory) || !nullableText(item.condition) || !nullableText(item.action) ||
      !nullableId(item.transferProjectId) || !nullableText(item.transferProjectName)) throw new Error(INVALID)
  return { id: item.id, handoverId, itemUnitId: item.itemUnitId, serialId: item.serialId, itemName: item.itemName,
    itemCategory: item.itemCategory, condition: item.condition, action: item.action,
    transferProjectId: item.transferProjectId, transferProjectName: item.transferProjectName }
}

function readEvidence(value: unknown): Handover['evidence'] {
  if (!value || typeof value !== 'object') throw new Error(INVALID)
  const evidence = value as NonNullable<Handover['evidence']>
  if (!['captured', 'legacy', 'pending'].includes(evidence.state) || !nullableText(evidence.capturedAt) ||
    (evidence.state !== 'legacy' ? !evidence.capturedAt : evidence.capturedAt !== null) ||
    !Array.isArray(evidence.units) || !Array.isArray(evidence.photoLog) ||
      evidence.unavailablePhotoRefs !== undefined && (!Array.isArray(evidence.unavailablePhotoRefs) || !evidence.unavailablePhotoRefs.every((r) => typeof r === 'string')) ||
      evidence.state === 'pending' && !evidence.unavailablePhotoRefs?.length) throw new Error(INVALID)
  for (const entry of evidence.units) {
    if (!entry || !id(entry.unitId) || entry.checklistAnswers !== null && (!Array.isArray(entry.checklistAnswers) || !entry.checklistAnswers.every((a) => a && typeof a.component === 'string' && ['present', 'missing', 'damaged', 'unchecked'].includes(a.status)))) throw new Error(INVALID)
    if (evidence.state !== 'legacy') {
      const original = readUnit(entry.original)
      if (original.id !== entry.unitId || entry.recovered !== null || !entry.entered ||
        !nullableText(entry.entered.serialId) || !nullableText(entry.entered.auditDate) || !nullableText(entry.entered.remarks)) throw new Error(INVALID)
    } else {
      if (entry.original !== null || entry.entered !== null || entry.recovered && readUnit(entry.recovered).id !== entry.unitId) throw new Error(INVALID)
    }
  }
  for (const photo of evidence.photoLog) if (!photo || !id(photo.id) || typeof photo.label !== 'string' ||
    typeof photo.photoEvidenceRef !== 'string' || !nullableId(photo.projectId) || !nullableText(photo.projectName) || typeof photo.createdAt !== 'string') throw new Error(INVALID)
  return evidence
}

function readHandover(value: unknown): Handover {
  if (!value || typeof value !== 'object') throw new Error(INVALID)
  const record = value as Record<string, unknown>
  if (!id(record.id) || !id(record.projectId) || !nullableText(record.projectName) || typeof record.handoverDate !== 'string' ||
      !nullableText(record.handedOverBy) || !nullableText(record.receivedBy) || !nullableText(record.notes) ||
      !nullableText(record.signatureRef) || !Array.isArray(record.items)) throw new Error(INVALID)
  const handoverId = record.id
  return { id: handoverId, projectId: record.projectId, projectName: record.projectName, handoverDate: record.handoverDate,
    handedOverBy: record.handedOverBy, receivedBy: record.receivedBy, notes: record.notes, signatureRef: record.signatureRef,
    items: record.items.map((item) => readItem(item, handoverId)),
    evidence: readEvidence(record.evidence) }
}

export async function listHandovers(token: string, projectId?: number): Promise<Handover[]> {
  const value = await requestInventory(token, `/v1/handovers${projectId === undefined ? '' : `?projectId=${encodeURIComponent(String(projectId))}`}`)
  if (!Array.isArray(value)) throw new Error(INVALID)
  const rows = value.map(readHandover)
  if (projectId !== undefined && rows.some((row) => row.projectId !== projectId)) throw new Error(INVALID)
  return rows
}

export async function createHandover(token: string, input: HandoverInput): Promise<Handover> {
  const record = readHandover(await requestInventory(token, '/v1/handovers', 'POST', input))
  if (record.projectId !== input.projectId) throw new Error(INVALID)
  return record
}
