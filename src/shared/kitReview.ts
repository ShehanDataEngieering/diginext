import type { KitCheck, ValuableUnit } from './ipc'

/** Expected and submitted parts remain reviewable even after definition changes. */
export function reviewKitComponents(state: Pick<ValuableUnit, 'checklist' | 'checklistVersions'>, check: KitCheck): string[] {
  const captured = state.checklistVersions.find((list) => list.version === check.submittedCheck?.checklistVersion)
  const submitted = check.submittedCheck?.answers.map((answer) => answer.component) ?? []
  return [...new Set([...(captured?.components ?? []), ...check.checklist.components, ...submitted, ...state.checklist.components])]
}
