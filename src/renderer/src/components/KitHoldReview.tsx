import { reviewKitComponents } from '@shared/kitReview'
import { KitCapturedFacts } from './KitCapturedFacts'
import { PhotoGalleryField } from './PhotoGalleryField'
import { PhotoThumbnail } from './PhotoThumbnail'
import { useState } from 'react'
import type { KitHold, KitComponentStatus, ValuableUnit } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { operationErrorMessage } from '@/lib/errors'

export function KitHoldReview({ state, hold, onSaved }: { state: ValuableUnit; hold: KitHold; onSaved: (s: ValuableUnit) => void }): React.JSX.Element {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [reason, setReason] = useState(''), [condition, setCondition] = useState('')
  const [decision, setDecision] = useState<'as-is' | 'restored'>('as-is')
  const [photoRefs, setPhotoRefs] = useState<string[]>([]), [overview, setOverview] = useState(false)
  const [answers, setAnswers] = useState<Record<string, KitComponentStatus>>({})
  const original = state.checks.find((c) => c.requestId === hold.requestId)!
  const components = reviewKitComponents(state, original)
  function changed(): void { setRequestId(crypto.randomUUID()) }
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  async function release(): Promise<void> {
    setSaving(true); setError('')
    try { onSaved(await window.api.valuable.release(state.history.unit.id, { requestId, holdId: hold.id, expectedRevision: state.history.revision, decision, reason, condition, expectedCorrectionVersion: state.corrections.filter((c) => c.checkRequestId === hold.requestId).length, restoration: decision === 'as-is' ? null : { checklistVersion: state.checklist.version, photoRefs, overviewConfirmed: overview, answers: components.map((component) => ({ component, status: answers[component] ?? 'unchecked' })), exceptionReason: null } })) }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <fieldset disabled={saving} className="border p-3 space-y-2"><legend>Review hold #{hold.id}</legend>
    <p>This decision applies only to hold #{hold.id} at unit movement revision {state.history.revision}.</p>
    <p>Original return check {hold.requestId} · Checklist version {original.checklist.version} · {original.entryActor} · {original.entryTime}</p>
    <KitCapturedFacts state={state} check={original} />
    {original.answers.map((a) => <p key={a.component}>{a.component}: {a.status}</p>)}
    <p>{[...original.missingFacts, ...original.problems].join('; ')}</p>
    {original.exception && <p>Original approved exception: {original.exception.reason} · {original.exception.actor} · {original.exception.entryTime}</p>}
    {original.photoRefs.map((ref) => <PhotoThumbnail key={ref} reference={ref} label="Held return original overview" />)}
    <p>Appended corrections reviewed: {state.corrections.filter((c) => c.checkRequestId === hold.requestId).length}. Read them with this original check below.</p>
    {error && <p role="alert">{error}</p>}
    <label>Release decision <select aria-label="Release decision" value={decision} onChange={(e) => { setDecision(e.target.value as typeof decision); changed() }}><option value="as-is">Accept as-is</option><option value="restored">Complete and usable again</option></select></label>
    <label>Release reason <Input aria-label="Release reason" value={reason} onChange={(e) => { setReason(e.target.value); setRequestId(crypto.randomUUID()) }} /></label>
    <label>Reviewed condition <Input aria-label="Reviewed condition" value={condition} onChange={(e) => { setCondition(e.target.value); setRequestId(crypto.randomUUID()) }} /></label>
    {decision === 'restored' && <>
      <PhotoGalleryField label="Restored kit overview and optional extra photos" refs={photoRefs} onChange={(refs) => { setPhotoRefs(refs); changed() }} />
      <label><input type="checkbox" checked={overview} onChange={(e) => { setOverview(e.target.checked); changed() }} /> Restored overview clearly shows kit and parts</label>
      {components.map((component) => <label className="block" key={component}>{component}<select aria-label={`Restored component ${component}`} value={answers[component] ?? 'unchecked'} onChange={(e) => { setAnswers({ ...answers, [component]: e.target.value as KitComponentStatus }); changed() }}>
        <option value="unchecked">Unchecked</option><option value="present">Present and usable</option><option value="missing">Missing</option><option value="damaged">Damaged</option>
      </select></label>)}
    </>}
    <Button onClick={release}>Release reviewed hold</Button>
  </fieldset>
}
