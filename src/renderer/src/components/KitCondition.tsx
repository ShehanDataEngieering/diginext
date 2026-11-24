import { KitCapturedFacts } from './KitCapturedFacts'
import { KitCorrection } from './KitCorrection'
import { KitHoldReview } from './KitHoldReview'
import { useEffect, useState } from 'react'
import { Camera, ClipboardList, MoveRight, ShieldAlert } from 'lucide-react'
import type { KitCapabilities, KitComponentStatus, Project, ValuableUnit } from '@shared/ipc'
import { UnitMovementFields, newUnitMovement, movementForUnit } from './UnitMovementFields'
import { PhotoGalleryField } from './PhotoGalleryField'
import { PhotoThumbnail } from './PhotoThumbnail'
import { Input } from './ui/input'
import { Button } from './ui/button'
import { operationErrorMessage } from '@/lib/errors'

export function KitCondition({ state, capabilities, onSaved }: { state: ValuableUnit; capabilities: KitCapabilities; onSaved: (saved: ValuableUnit) => void }): React.JSX.Element {
  const [components, setComponents] = useState(state.checklist.components.join('\n'))
  const [projects, setProjects] = useState<Project[]>([])
  const [destination, setDestination] = useState('')
  const [event, setEvent] = useState(newUnitMovement)
  const [photoRefs, setPhotoRefs] = useState<string[]>([])
  const [overview, setOverview] = useState(false)
  const [answers, setAnswers] = useState<Record<string, KitComponentStatus>>({})
  const [exception, setException] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { let current = true; window.api.projects.list().then((p) => { if (current) setProjects(p) }).catch((e) => { if (current) setError(operationErrorMessage(e)) }); return () => { current = false } }, [])
  async function saveChecklist(): Promise<void> {
    setSaving(true); setError('')
    try { onSaved(await window.api.valuable.checklist(state.history.unit.id, { expectedVersion: state.checklist.version, components: components.split('\n').map((c) => c.trim()).filter(Boolean) })) }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  async function move(): Promise<void> {
    setSaving(true); setError('')
    try {
      const saved = await window.api.valuable.move(state.history.unit.id, { movement: movementForUnit(event, state.history.unit),
        toProjectId: destination === '' ? null : Number(destination), check: { checklistVersion: state.checklist.version, photoRefs, overviewConfirmed: overview,
          answers: state.checklist.components.map((component) => ({ component, status: answers[component] ?? 'unchecked' })), exceptionReason: exception ? reason : null } })
      onSaved(saved)
    } catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  const disabled = !state.valuable || state.history.unit.removedFromInventory || state.history.unit.status === 'Retired-Damaged'
  return <section className="space-y-4" aria-label="Kit condition checks">
    {error && <p role="alert">{error}</p>}
    {state.holds.map((hold) => <div className="space-y-2 rounded-lg border border-warning/35 bg-warning-surface p-3" key={hold.id}><strong className="flex items-center gap-2 text-warning"><ShieldAlert aria-hidden="true" className="size-5" /> Review Hold · reassignment blocked</strong><p>{hold.reasons.join('; ')}</p><p>Recorded by {hold.entryActor} at {hold.entryTime}</p>{capabilities.canReview && <KitHoldReview state={state} hold={hold} onSaved={onSaved} />}</div>)}
    {state.releases.map((r) => <p key={r.requestId}>Released hold #{r.holdId}: {r.decision} · {r.reason} · {r.condition} · {r.entryActor} · {r.entryTime}</p>)}
    <p className="inline-flex rounded-full bg-selected px-3 py-1 text-label font-medium text-primary">Current checklist version: {state.checklist.version || 'Not configured'}</p>
    {capabilities.canReview && <fieldset disabled={saving} className="space-y-2 border p-3"><legend>Expected kit components</legend>
      <label>Components, one per line <textarea aria-label="Expected components" className="block w-full border p-2" value={components} onChange={(e) => setComponents(e.target.value)} /></label>
      <Button onClick={saveChecklist}>Save kit checklist</Button>
    </fieldset>}
    <fieldset disabled={saving || disabled} className="space-y-3 rounded-lg border bg-card p-4"><legend className="flex items-center gap-2 px-1 text-section"><MoveRight aria-hidden="true" className="size-5 text-primary" /> Outgoing, transfer or physical return</legend>
      <label>Destination <select aria-label="Kit destination" value={destination} onChange={(e) => { setDestination(e.target.value); setEvent({ ...event, requestId: crypto.randomUUID() }) }}>
        <option value="">Return to stock</option>{projects.filter((p) => p.status === 'active' && p.id !== state.history.unit.assignedProjectId).map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}
      </select></label>
      <UnitMovementFields compact value={event} onChange={(value) => setEvent({ ...value, requestId: crypto.randomUUID() })} />
      <div className="space-y-3 rounded-md border bg-secondary p-3">
        <h3 className="flex items-center gap-2 text-section"><Camera aria-hidden="true" className="size-5 text-primary" /> Kit photos and checklist</h3>
        <p className="text-label text-muted-foreground">Attach a clear overview and check every expected component. Extra photos are optional. Incomplete physical returns are saved with a review hold.</p>
        <PhotoGalleryField label="Kit overview and optional extra photos" refs={photoRefs} onChange={(refs) => { setPhotoRefs(refs); setEvent({ ...event, requestId: crypto.randomUUID() }) }} />
        <label className="block"><input type="checkbox" checked={overview} onChange={(e) => { setOverview(e.target.checked); setEvent({ ...event, requestId: crypto.randomUUID() }) }} /> The first photo clearly shows the kit and included parts</label>
        {state.checklist.components.map((component) => <label className="block" key={component}>{component} <select aria-label={`Component ${component}`} value={answers[component] ?? 'unchecked'} onChange={(e) => { setAnswers({ ...answers, [component]: e.target.value as KitComponentStatus }); setEvent({ ...event, requestId: crypto.randomUUID() }) }}>
          <option value="unchecked">Unchecked</option><option value="present">Present and usable</option><option value="missing">Missing</option><option value="damaged">Damaged</option>
        </select></label>)}
      </div>
      {capabilities.canReview && <><label className="block"><input type="checkbox" checked={exception} onChange={(e) => { setException(e.target.checked); setEvent({ ...event, requestId: crypto.randomUUID() }) }} /> Approve an incomplete-check exception</label>
        {exception && <label>Exception approval reason <Input aria-label="Exception approval reason" value={reason} onChange={(e) => { setReason(e.target.value); setEvent({ ...event, requestId: crypto.randomUUID() }) }} /></label>}</>}
      <Button disabled={saving} onClick={move}>{exception ? 'Approve exception and save movement' : 'Save kit movement'}</Button>
    </fieldset>
    <section aria-label="Original kit checks" className="space-y-2 rounded-lg border bg-card p-4"><h3 className="flex items-center gap-2 text-section"><ClipboardList aria-hidden="true" className="size-5 text-primary" /> Original completed and pending checks</h3>
      {state.checks.length === 0 && <p className="rounded-md border border-dashed p-3 text-label text-muted-foreground">No checks recorded. Earlier checks have not been inferred.</p>}
      {state.checks.map((check) => <details key={check.requestId}><summary>{check.movement.eventDate} · {check.toProjectId === null ? 'Physical return' : 'Outgoing / transfer'} · {check.complete ? 'Required evidence complete' : 'Evidence incomplete'}</summary>
        <p>Checklist version {check.checklist.version} · {check.entryActor} · {check.entryTime}</p>
        <KitCapturedFacts state={state} check={check} />
        {check.answers.map((a) => <p key={a.component}>{a.component}: {a.status}</p>)}
        <p>{[...check.missingFacts, ...check.problems].join('; ')}</p>
        {!check.exception && check.submittedCheck?.exceptionReason != null && <p>Exception not approved: {check.submittedCheck.exceptionReason || 'Reason missing'}</p>}
        {check.exception && <p>Approved exception: {check.exception.reason} · {check.exception.actor} · {check.exception.entryTime}</p>}
        {[...new Set([...check.photoRefs, ...(check.unavailablePhotoRefs ?? [])])].map((reference) => <PhotoThumbnail key={reference} reference={reference} label={check.unavailablePhotoRefs?.includes(reference) ? 'Original photo awaiting verification at capture' : 'Original kit overview'} />)}
        {check.original.photoRefs.length > 0 && <><p>Original gallery at movement</p>{check.original.photoRefs.map((reference) => <PhotoThumbnail key={reference} reference={reference} label="Original gallery photo" />)}</>}
        <KitCorrection state={state} check={check} onSaved={onSaved} />
      </details>)}
    </section>
  </section>
}
