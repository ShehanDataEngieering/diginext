import type { KitCheck, ValuableUnit } from '@shared/ipc'

export function KitCapturedFacts({ state, check }: { state: ValuableUnit; check: KitCheck }): React.JSX.Element | null {
  const input = check.submittedCheck
  if (!input) return null
  const captured = state.checklistVersions.find((list) => list.version === input.checklistVersion)
  const components = [...new Set([...(captured?.components ?? []), ...input.answers.map((answer) => answer.component)])]
  return <section aria-label="Original captured check facts" className="border p-2">
    <p>Captured checklist version {input.checklistVersion}</p>
    <p>Checklist effective at check commit: version {check.checklist.version}</p>
    {!captured && <p>The captured expected list is unavailable; submitted facts remain recorded.</p>}
    {components.map((component) => <p key={component}>Captured {component}: {input.answers.find((answer) => answer.component === component)?.status ?? 'unchecked'}</p>)}
    <p>Captured overview: {input.overviewConfirmed ? 'Confirmed clear' : 'Not confirmed clear'} · {input.photoRefs.length} original ordered photos shown with this check.</p>
    {input.exceptionReason !== null && <p>Captured exception request: {input.exceptionReason || 'Reason missing'} · {check.exception ? 'Approved decision recorded separately' : 'Not approved'}</p>}
  </section>
}
