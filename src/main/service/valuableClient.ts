import type { KitReleaseInput, KitCorrectionInput } from '../../shared/ipc'
import type { KitChecklistInput, KitMoveInput } from '../../shared/ipc'
import type { KitCapabilities, KitReviewerInput } from '../../shared/ipc'
import type { ValuableDesignationInput, ValuableUnit } from '../../shared/ipc'
import { readHistory } from './unitStayClient'
import { requestInventory } from './inventoryClient'
function readValuable(value: unknown): ValuableUnit {
  const unit = value as ValuableUnit
  if (!unit || typeof unit.valuable !== 'boolean' || !unit.checklist || !Number.isSafeInteger(unit.checklist.version) || unit.checklist.version < 0 ||
      !Array.isArray(unit.checklist.components) || !unit.checklist.components.every((c) => typeof c === 'string') ||
      !Array.isArray(unit.checks) || !unit.checks.every((c) => c && Number.isSafeInteger(c.unitId) && typeof c.requestId === 'string' && typeof c.entryActor === 'string' && typeof c.entryTime === 'string' &&
        typeof c.complete === 'boolean' && Array.isArray(c.answers) && c.answers.every((a) => a && typeof a.component === 'string' && ['present', 'missing', 'damaged', 'unchecked'].includes(a.status)) && Array.isArray(c.photoRefs) && c.photoRefs.every((r) => typeof r === 'string') && Array.isArray(c.missingFacts) && Array.isArray(c.problems)) ||
      !Array.isArray(unit.checklistVersions) || !unit.checklistVersions.every((v) => v && Number.isSafeInteger(v.version) && v.version > 0 && Array.isArray(v.components) && v.components.every((c) => typeof c === 'string')) ||
      !Array.isArray(unit.releases) || !unit.releases.every((r) => r && Number.isSafeInteger(r.holdId) && typeof r.requestId === 'string' && typeof r.checkRequestId === 'string' && ['as-is','restored'].includes(r.decision) && typeof r.reason === 'string' && typeof r.condition === 'string' && typeof r.entryActor === 'string' && typeof r.entryTime === 'string') ||
      !Array.isArray(unit.corrections) || !unit.corrections.every((c) => c && typeof c.requestId === 'string' && typeof c.checkRequestId === 'string' && Number.isSafeInteger(c.version) && c.version > 0 && typeof c.reason === 'string' && typeof c.condition === 'string' && typeof c.entryActor === 'string' && typeof c.entryTime === 'string' && Array.isArray(c.photoRefs) && c.photoRefs.every((r) => typeof r === 'string') && Array.isArray(c.answers) && c.answers.every((a) => a && typeof a.component === 'string' && ['present','missing','damaged','unchecked'].includes(a.status))) ||
      !Array.isArray(unit.holds) || !unit.holds.every((h) => h && Number.isSafeInteger(h.id) && h.unitId === unit.history?.unit?.id && Array.isArray(h.reasons) && h.reasons.every((r) => typeof r === 'string') && typeof h.entryActor === 'string' && typeof h.entryTime === 'string')) throw new Error('Inventory service returned invalid valuable unit details.')
  return { ...unit, history: readHistory(unit.history) }
}
export async function listValuableUnits(token: string): Promise<ValuableUnit[]> {
  const units = await requestInventory(token, '/v1/valuable-units')
  if (!Array.isArray(units)) throw new Error('Inventory service returned an invalid valuable unit list.')
  return units.map(readValuable)
}
export async function setValuableUnit(token: string, id: number, input: ValuableDesignationInput): Promise<ValuableUnit> {
  return readValuable(await requestInventory(token, `/v1/valuable-units/${encodeURIComponent(id)}`, 'PUT', input))
}

function readCapabilities(value: unknown): KitCapabilities {
  const c = value as KitCapabilities
  if (!c || typeof c.canAppoint !== 'boolean' || typeof c.canReview !== 'boolean' || !Array.isArray(c.reviewers) || !c.reviewers.every((r) => r && typeof r.issuer === 'string' && typeof r.subject === 'string')) throw new Error('Invalid kit reviewer capabilities.')
  return c
}
export async function getKitReviewers(token: string): Promise<KitCapabilities> { return readCapabilities(await requestInventory(token, '/v1/kit-reviewers')) }
export async function setKitReviewer(token: string, input: KitReviewerInput): Promise<KitCapabilities> { return readCapabilities(await requestInventory(token, '/v1/kit-reviewers', 'POST', input)) }

export async function setKitChecklist(token: string, id: number, input: KitChecklistInput): Promise<ValuableUnit> { return readValuable(await requestInventory(token, `/v1/valuable-units/${encodeURIComponent(id)}/checklist`, 'POST', input)) }
export async function moveValuableUnit(token: string, id: number, input: KitMoveInput): Promise<ValuableUnit> { return readValuable(await requestInventory(token, `/v1/valuable-units/${encodeURIComponent(id)}/move`, 'POST', input)) }
export async function releaseKitHold(token: string, id: number, input: KitReleaseInput): Promise<ValuableUnit> { return readValuable(await requestInventory(token, `/v1/valuable-units/${encodeURIComponent(id)}/release`, 'POST', input)) }
export async function appendKitCorrection(token: string, id: number, input: KitCorrectionInput): Promise<ValuableUnit> { return readValuable(await requestInventory(token, `/v1/valuable-units/${encodeURIComponent(id)}/corrections`, 'POST', input)) }
