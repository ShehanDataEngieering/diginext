import { useEffect, useRef, useState } from 'react'
import { CalendarClock, ClipboardCheck, RefreshCw, ShieldCheck } from 'lucide-react'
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
  return <section aria-label="Insurance and inspection records" className="space-y-4 rounded-lg border bg-card p-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-section"><CalendarClock aria-hidden="true" className="size-5 text-primary" /> Insurance and inspection records</h3>
        <p className="mt-1 text-label text-muted-foreground">Renewal and inspection dates for this vehicle.</p>
      </div>
      {history && !error && <Button variant="outline" onClick={() => setAttempt(a => a + 1)}><RefreshCw aria-hidden="true" /> Refresh records</Button>}
    </header>
    {error ? <div className="space-y-2"><p role="alert" className="text-destructive">{error}</p><Button onClick={() => setAttempt(a => a + 1)}>Retry records</Button></div> : !history ? <p role="status" className="loading-status">Loading records…</p> : <>
      <div className="grid gap-3 md:grid-cols-2">
        {(['insurance', 'inspection'] as const).map(kind => {
          const state = history[kind]
          const current = state.records.at(-1)
          const overdue = state.status === 'expired' || state.status === 'overdue'
          const dueSoon = state.daysRemaining !== null && state.daysRemaining >= 0 && state.daysRemaining <= 7
          const tone = overdue ? 'bg-destructive-surface text-destructive'
            : dueSoon ? 'bg-warning-surface text-warning'
              : state.status === 'active' ? 'bg-success-surface text-success' : 'bg-accent text-accent-foreground'
          const Icon = kind === 'insurance' ? ShieldCheck : ClipboardCheck
          return <article key={kind} className="min-w-0 space-y-3 rounded-md border bg-secondary p-3">
            <h4 className="flex items-center gap-2 text-section capitalize"><Icon aria-hidden="true" className="size-5 text-primary" />{kind}</h4>
            <p data-testid={`${kind}-status`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-muted-foreground">
              <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${tone}`}>{state.status.replaceAll('-', ' ')}</span>
              {state.daysRemaining !== null && <strong className="tabular-nums">{overdue ? `${Math.abs(state.daysRemaining)} days overdue` : `${state.daysRemaining} days remaining`}</strong>}
            </p>
            {current && <div className="space-y-1 border-t pt-2">
              <p className="text-label text-muted-foreground">{kind === 'insurance' ? 'Expiry date' : 'Official deadline'}</p>
              <p data-testid={`${kind}-current`} className="text-label text-muted-foreground wrap-anywhere">
                {current.facts.kind === 'insurance' && <span>{current.facts.company} / {current.facts.policyNumber} / {current.facts.startDate} / </span>}
                <time dateTime={current.facts.deadline} className="text-section text-foreground tabular-nums">{current.facts.deadline}</time>
                {current.facts.kind === 'insurance' && <span> / SEK {current.facts.premium}</span>}
                {current.completionDate && ` / Completed: ${current.completionDate}`}
              </p>
            </div>}
            {history.canMaintain && <div className="flex flex-wrap gap-2">
              {current ? <><Button onClick={() => open(kind, 'complete', current)}>{actionLabel('complete', kind)}</Button><Button variant="outline" onClick={() => open(kind, 'correct', current)}>{actionLabel('correct', kind)}</Button></> : <Button onClick={() => open(kind, 'record')}>{actionLabel('record', kind)}</Button>}
            </div>}
            {current && <details><summary className="cursor-pointer text-label font-medium text-primary">{kind === 'insurance' ? 'Insurance' : 'Inspection'} audit history</summary><div data-testid={`${kind}-audit`} className="mt-2 space-y-2 text-label wrap-anywhere">{state.records.map(r => <p key={r.revision}>Revision {r.revision}: {r.action} / {factsText(r.facts)} / Completed: {r.completionDate ?? 'Not recorded'} / Reason: {r.reason || 'Initial record'} / {r.entryActor} / {r.entryTime}</p>)}</div></details>}
          </article>
        })}
      </div>
      <p className="text-label text-muted-foreground">As of {history.today} in Stockholm. {!history.canMaintain && 'Only Avishka or appointed Reminder Maintainers may change these records.'}</p>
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
