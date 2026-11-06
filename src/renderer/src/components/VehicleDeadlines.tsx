import { useEffect, useRef, useState } from 'react'
import type { DeadlineFacts, DeadlineHistory, DeadlineInput, DeadlineRecord } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from './ui/sheet'
import { operationErrorMessage } from '@/lib/errors'

function factsText(f: DeadlineFacts): string {
  return f.kind === 'insurance' ? `${f.company} / ${f.policyNumber} / ${f.startDate} / ${f.deadline} / SEK ${f.premium}` : f.deadline
}
const actionLabel = (action: DeadlineInput['action'], kind: DeadlineFacts['kind']): string => `${action === 'record' ? 'Record' : action === 'correct' ? 'Correct' : kind === 'insurance' ? 'Renew' : 'Complete'} ${kind}`

export function VehicleDeadlines({ vehicleId }: { vehicleId: number }): React.JSX.Element {
  const generation = useRef(0)
  const [history, setHistory] = useState<DeadlineHistory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<DeadlineInput | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    const epoch = ++generation.current
    setError(null)
    window.api.deadlines.history(vehicleId).then(h => { if (!cancelled && epoch === generation.current) setHistory(h) }).catch(e => { if (!cancelled && epoch === generation.current) setError(operationErrorMessage(e)) })
    return () => { cancelled = true }
  }, [vehicleId, attempt])
  function open(kind: DeadlineFacts['kind'], action: DeadlineInput['action'], current?: DeadlineRecord): void {
    const empty: DeadlineFacts = kind === 'insurance' ? { kind, company: '', policyNumber: '', startDate: '', deadline: '', premium: '', currency: 'SEK' } : { kind, deadline: '' }
    setSaveError(null)
    setForm({ requestId: crypto.randomUUID(), expectedRevision: current?.revision ?? 0, action, completionDate: action === 'correct' ? current?.completionDate ?? null : null, reason: '', facts: current ? { ...current.facts, ...(action === 'complete' ? { deadline: '' } : {}) } : empty })
  }
  async function save(): Promise<void> {
    if (!form || saving) return
    setSaving(true); setSaveError(null)
    try {
      const saved = await window.api.deadlines.save(vehicleId, form)
      generation.current++; setHistory(saved); setError(null); setForm(null)
    } catch (e) { setSaveError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <section className="rounded-md border p-4">
    <h3>Insurance and inspection records</h3>
    <p className="text-sm text-muted-foreground">Insurance premiums are separate from maintenance totals. Inspection uses the manually entered official deadline.</p>
    {error ? <><p role="alert">{error}</p><Button onClick={() => setAttempt(a => a + 1)}>Retry records</Button></> : !history ? <p>Loading records…</p> : <>
      <Button variant="outline" onClick={() => setAttempt(a => a + 1)}>Refresh records</Button>
      {!history.canMaintain && <p>Only Avishka or appointed Reminder Maintainers may change these records.</p>}
      {(['insurance','inspection'] as const).map(kind => {
        const state = history[kind], current = state.records.at(-1)
        return <div key={kind} className="mt-4 border-t pt-3">
          <h4 className="capitalize">{kind}</h4>
          <p data-testid={`${kind}-status`}>{state.status}; days remaining: {state.daysRemaining ?? '—'} (Stockholm date: {history.today})</p>
          {current && <p data-testid={`${kind}-current`}>{factsText(current.facts)}{current.completionDate && ` / Completed: ${current.completionDate}`}</p>}
          {history.canMaintain && (current ? <><Button onClick={() => open(kind, 'complete', current)}>{actionLabel('complete', kind)}</Button><Button variant="outline" onClick={() => open(kind, 'correct', current)}>{actionLabel('correct', kind)}</Button></> : <Button onClick={() => open(kind, 'record')}>{actionLabel('record', kind)}</Button>)}
          {current && <details><summary>{kind === 'insurance' ? 'Insurance' : 'Inspection'} audit history</summary><div data-testid={`${kind}-audit`}>{state.records.map(r => <p key={r.revision}>Revision {r.revision}: {r.action} / {factsText(r.facts)} / Completed: {r.completionDate ?? 'Not recorded'} / Reason: {r.reason || 'Initial record'} / {r.entryActor} / {r.entryTime}</p>)}</div></details>}
        </div>
      })}
    </>}
    <Sheet open={form !== null} onOpenChange={open => { if (!open && !saving) setForm(null) }}><SheetContent><SheetHeader><SheetTitle>{form ? actionLabel(form.action, form.facts.kind) : 'Record'}</SheetTitle></SheetHeader><SheetBody className="flex flex-col gap-4">
      {saveError && <p role="alert">{saveError}</p>}
      {form?.facts.kind === 'insurance' && ([['company','Insurance company'],['policyNumber','Policy number'],['startDate','Start date'],['deadline','Expiry date'],['premium','Premium (SEK)']] as const).map(([key,label]) => <div key={key}><Label htmlFor={`deadline-${key}`}>{label}</Label><Input id={`deadline-${key}`} disabled={saving} type={key === 'startDate' || key === 'deadline' ? 'date' : 'text'} value={form.facts[key]} onChange={e => setForm({ ...form, facts: { ...form.facts, [key]: e.target.value } })} /></div>)}
      {form?.facts.kind === 'inspection' && <div><Label htmlFor="official-deadline">Official inspection deadline</Label><Input id="official-deadline" type="date" disabled={saving} value={form.facts.deadline} onChange={e => setForm({ ...form, facts: { kind: 'inspection', deadline: e.target.value } })} /></div>}
      {form && (form.action === 'complete' || form.completionDate !== null) && <div><Label htmlFor="completion-date">Completion date</Label><Input id="completion-date" type="date" value={form.completionDate ?? ''} disabled={saving} onChange={e => setForm({ ...form, completionDate: e.target.value || null })} /></div>}
      {form?.action === 'correct' && <div><Label htmlFor="deadline-reason">Correction reason</Label><Input id="deadline-reason" disabled={saving} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></div>}
    </SheetBody><SheetFooter><Button disabled={saving} variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button disabled={saving} onClick={save}>Save record</Button></SheetFooter></SheetContent></Sheet>
  </section>
}
