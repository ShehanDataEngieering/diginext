import { useEffect, useRef, useState } from 'react'
import type { KitCapabilities, KitComponentStatus, KitMoveInput, ValuableUnit } from '../shared/ipc'
import { request, ServiceFailure } from './api'
import { uploadPhoto } from './photoUpload'

/** The website submits the existing trusted kit operation, including its receipt.
 * Failed uploads keep acknowledged originals; uncertain movements keep exact bytes.
 */
export function KitMovement({ state, projectId, onSaved, onLock, onBusy, onError, onMessage }: {
  state: ValuableUnit; projectId: number; onSaved: (value: ValuableUnit) => void
  onLock: (locked: boolean) => void; onBusy: (busy: boolean) => void
  onError: (error: unknown) => void; onMessage: (message: string) => void
}) {
  const [capabilities, setCapabilities] = useState<KitCapabilities | null>(null)
  const [date, setDate] = useState(''), [order, setOrder] = useState(''), [person, setPerson] = useState('')
  const [returning, setReturning] = useState(false), [confirmed, setConfirmed] = useState(false)
  const [files, setFiles] = useState<File[]>([]), [overview, setOverview] = useState(false)
  const [answers, setAnswers] = useState<Record<string, KitComponentStatus>>({})
  const [exception, setException] = useState(false), [reason, setReason] = useState('')
  const [locked, setLocked] = useState(false), [busy, setBusy] = useState(false)
  const [originals, setOriginals] = useState<string[]>([])
  const uploaded = useRef(new Map<File, string>())
  const pending = useRef<KitMoveInput | null>(null)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    void request<KitCapabilities>('kit-reviewers').then(c => { if (active.current) setCapabilities(c) }).catch(e => { if (active.current) onError(e) })
    return () => { active.current = false }
  }, [])
  const unit = state.history.unit
  const root = `valuable-units/${unit.id}`
  const lock = (value: boolean) => { setLocked(value); onLock(value) }
  const working = (value: boolean) => { setBusy(value); onBusy(value) }
  const reset = () => { setReturning(false); pending.current = null; uploaded.current.clear(); setOriginals([]); setFiles([]); setOverview(false); setAnswers({}); setException(false); setReason(''); setConfirmed(false); lock(false) }
  async function save() {
    if (busy) return
    if (!pending.current && !returning && unit.assignedProjectId !== null && !confirmed) { onMessage('Confirm the cross-project transfer first.'); return }
    working(true); lock(true); onMessage('Saving kit evidence and movement…')
    try {
      if (!pending.current) {
        if (files.length > 20) throw new ServiceFailure(400, 'Choose at most 20 original photos.')
        for (const file of files) {
          if (uploaded.current.has(file)) continue
          const reference = await uploadPhoto(file)
          if (!active.current) return
          uploaded.current.set(file, reference); setOriginals([...uploaded.current.values()])
        }
        pending.current = { toProjectId: returning ? null : projectId,
          movement: { requestId: crypto.randomUUID(), expectedRevision: state.history.revision, fromProjectId: unit.assignedProjectId,
            eventDate: date, eventOrder: Number(order), assignedBy: { kind: 'name', name: person }, reason: '' },
          check: { checklistVersion: state.checklist.version, photoRefs: files.map(f => uploaded.current.get(f)!), overviewConfirmed: overview,
            answers: state.checklist.components.map(component => ({ component, status: answers[component] ?? 'unchecked' })), exceptionReason: exception ? reason.trim() : null } }
      }
      if (!active.current) return
      const saved = await request<ValuableUnit>(`${root}/move`, 'POST', pending.current)
      if (!active.current) return
      const receipt = saved.checks.find(c => c.requestId === pending.current!.movement.requestId)
      const submitted = receipt?.submittedCheck
      const expected = pending.current.check
      if (saved.history.unit.id !== unit.id || saved.history.unit.assignedProjectId !== pending.current.toProjectId || !receipt ||
          receipt.toProjectId !== pending.current.toProjectId || !submitted || submitted.checklistVersion !== expected.checklistVersion ||
          submitted.overviewConfirmed !== expected.overviewConfirmed || submitted.exceptionReason !== expected.exceptionReason ||
          submitted.photoRefs.length !== expected.photoRefs.length || submitted.photoRefs.some((ref, i) => ref !== expected.photoRefs[i]) ||
          submitted.answers.length !== expected.answers.length || submitted.answers.some((answer, i) => answer.component !== expected.answers[i].component || answer.status !== expected.answers[i].status)) throw new ServiceFailure(0, 'Kit save outcome is unconfirmed. Retry the same save online.')
      onSaved(saved); reset()
      onMessage(saved.holds.length ? 'Physical return saved with Review Hold. Reassignment blocked.' : 'Kit movement and evidence saved. Ready for next scan.')
    } catch (e) { if (active.current) onError(e) }
    finally { if (active.current) working(false) }
  }
  async function refresh() {
    working(true)
    try {
      const rows = await request<ValuableUnit[]>('valuable-units')
      if (!active.current) return
      const current = rows.find(s => s.history.unit.id === unit.id)
      if (!current || current.history.unit.serialId !== unit.serialId) throw new ServiceFailure(409, 'Unit identity changed. Scan the current label again.')
      onSaved(current); reset(); onMessage('Current kit refreshed. Check details and current checklist before a new save.')
    } catch (e) { if (active.current) onError(e) }
    finally { if (active.current) working(false) }
  }
  return <section aria-label="Valuable kit evidence">
    {state.holds.map(h => <p key={h.id}>Review Hold · reassignment blocked: {h.reasons.join('; ')}</p>)}
    <p>Current checklist version: {state.checklist.version || 'Not configured'}</p>
    <p>A clear overview of the kit and included parts and an answer for every component are required. Extra originals are optional. Incomplete physical returns are recorded with a hold.</p>
    <form onSubmit={e => { e.preventDefault(); void save() }}>
      <fieldset disabled={busy || locked}>
        {unit.assignedProjectId !== null && <label><input type="checkbox" checked={returning} onChange={e => { setReturning(e.target.checked); setConfirmed(false) }} />Record physical return to stock</label>}
        <label>Event date<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>Event order<input type="number" min="1" step="1" required value={order} onChange={e => setOrder(e.target.value)} /></label>
        <label>Assigned by name<input required value={person} onChange={e => setPerson(e.target.value)} /></label>
        <label>Kit overview and optional extra photos<input type="file" multiple capture="environment" accept="image/jpeg,image/png,image/gif,image/webp,image/bmp" onChange={e => setFiles([...files, ...Array.from(e.target.files ?? [])])} /></label>
        {files.map((file, index) => <p key={index}>{file.name} <button type="button" onClick={() => setFiles(files.filter((_, i) => i !== index))}>Remove photo {index + 1}</button></p>)}
        <label><input type="checkbox" checked={overview} onChange={e => setOverview(e.target.checked)} />The first photo clearly shows the kit and included parts</label>
        {state.checklist.components.map(component => <label key={component}>Component {component}<select aria-label={`Component ${component}`} value={answers[component] ?? 'unchecked'} onChange={e => setAnswers({ ...answers, [component]: e.target.value as KitComponentStatus })}>
          <option value="unchecked">Unchecked</option><option value="present">Present and usable</option><option value="missing">Missing</option><option value="damaged">Damaged</option>
        </select></label>)}
        {capabilities && !capabilities.canReview && <p>Reviewer approval unavailable to this account.</p>}
        {capabilities?.canReview && <><label><input type="checkbox" checked={exception} onChange={e => setException(e.target.checked)} />Approve an incomplete-check exception</label>
          {exception && <label>Exception approval reason<input required value={reason} onChange={e => setReason(e.target.value)} /></label>}</>}
        {!returning && unit.assignedProjectId !== null && <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Confirm transfer from {unit.projectName} to selected project</label>}
      </fieldset>
      <p>{originals.length} original photos uploaded. {locked && 'Keep this page open to retry; refresh to review current state before changing this action.'}</p>
      <button disabled={busy}>{locked ? 'Retry same kit save' : 'Save assignment'}</button>
    </form>
    <button disabled={busy} onClick={() => void refresh()}>Refresh kit / cancel</button>
    <section aria-label="Original kit checks">{state.checks.map(check => <details key={check.requestId}><summary>{check.movement.eventDate} · {check.toProjectId === null ? 'Physical return' : 'Outgoing / transfer'} · {check.complete ? 'Required evidence complete' : 'Evidence incomplete'}</summary>
      <p>Checklist version {check.checklist.version} · {check.entryActor} · {check.entryTime}</p>
      {check.answers.map(a => <p key={a.component}>{a.component}: {a.status}</p>)}
      <p>{[...check.missingFacts, ...check.problems].join('; ')}</p>
      {check.exception && <p>Approved exception: {check.exception.reason} · {check.exception.actor} · {check.exception.entryTime}</p>}
      {check.photoRefs.map(ref => <OriginalPhoto key={ref} reference={ref} />)}
    </details>)}</section>
  </section>
}


function OriginalPhoto({ reference }: { reference: string }) {
  const [data, setData] = useState(''), [error, setError] = useState('')
  return <div><button onClick={async () => { try { setData(await request<string>(`photos/${reference}`)); setError('') } catch { setError('Original unavailable. Retry online.') } }}>Open original kit photo</button>
    {data && <img style={{ maxWidth: '100%' }} src={data} alt="Original kit evidence" />}{error && <p role="alert">{error}</p>}</div>
}
