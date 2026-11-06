import { useState } from 'react'
import type { KitCheck, KitComponentStatus, ValuableUnit } from '@shared/ipc'
import { Input } from './ui/input'
import { Button } from './ui/button'
import { PhotoGalleryField } from './PhotoGalleryField'
import { PhotoThumbnail } from './PhotoThumbnail'
import { operationErrorMessage } from '@/lib/errors'

export function KitCorrection({ state, check, onSaved }: { state: ValuableUnit; check: KitCheck; onSaved: (s: ValuableUnit) => void }): React.JSX.Element {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [reason, setReason] = useState(''), [condition, setCondition] = useState('')
  const [photoRefs, setPhotoRefs] = useState<string[]>([]), [answers, setAnswers] = useState<Record<string, KitComponentStatus>>({})
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  const versions = state.corrections.filter((c) => c.checkRequestId === check.requestId)
  function changed(): void { setRequestId(crypto.randomUUID()) }
  async function append(): Promise<void> {
    setSaving(true); setError('')
    try {
      onSaved(await window.api.valuable.correct(state.history.unit.id, { requestId, checkRequestId: check.requestId, expectedVersion: versions.length, reason, condition, photoRefs,
        answers: Object.entries(answers).map(([component, status]) => ({ component, status })) }))
      setReason(''); setCondition(''); setPhotoRefs([]); setAnswers({}); changed()
    } catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <section aria-label="Appended check corrections" className="space-y-2">
    {versions.map((c) => <div className="border p-2" key={c.requestId}><p>Correction {c.version} · {c.reason}</p><p>{c.condition}</p>
      <p>{c.entryActor} · {c.entryTime} · Original checklist version {check.checklist.version}</p>
      {c.answers.map((a) => <p key={a.component}>{a.component}: {a.status}</p>)}
      {c.photoRefs.map((ref) => <PhotoThumbnail key={ref} reference={ref} label="Appended correction photo" />)}</div>)}
    <fieldset disabled={saving} className="space-y-2 border p-3"><legend>Append a correction to this check</legend>
      <p>The original remains unchanged. A correction does not release a hold or grant reviewer powers.</p>
      {error && <p role="alert">{error}</p>}
      <label>Correction reason <Input aria-label="Correction reason" value={reason} onChange={(e) => { setReason(e.target.value); changed() }} /></label>
      <label>Corrected condition <Input aria-label="Corrected condition" value={condition} onChange={(e) => { setCondition(e.target.value); changed() }} /></label>
      {check.checklist.components.map((component) => <label key={component}>{component}<select aria-label={`Corrected component ${component}`} value={answers[component] ?? ''} onChange={(e) => { const next = { ...answers }; if (e.target.value) next[component] = e.target.value as KitComponentStatus; else delete next[component]; setAnswers(next); changed() }}>
        <option value="">No correction</option><option value="present">Present and usable</option><option value="missing">Missing</option><option value="damaged">Damaged</option><option value="unchecked">Unchecked</option>
      </select></label>)}
      <PhotoGalleryField label="Optional correction photos" refs={photoRefs} onChange={(refs) => { setPhotoRefs(refs); changed() }} />
      <Button onClick={append}>Append check correction</Button>
    </fieldset>
  </section>
}
