import { useEffect, useRef, useState } from 'react'
import type { AppUser, ReminderAuthorityState, ReminderDesignationInput } from '@shared/ipc'
import { Button } from './ui/button'
import { Label } from './ui/label'
import { operationErrorMessage } from '@/lib/errors'

export function ReminderAuthority(): React.JSX.Element {
  const generation = useRef(0)
  const [state, setState] = useState<ReminderAuthorityState | null>(null)
  const [users, setUsers] = useState<AppUser[]>([])
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState<ReminderDesignationInput | null>(null)
  useEffect(() => {
    let cancelled = false
    const epoch = ++generation.current
    setError(null)
    window.api.reminders.authority().then(async s => [s, s.canAppoint ? await window.api.users.list('') : []] as const).then(([s,u]) => { if (!cancelled && epoch === generation.current) { setState(s); setUsers(u); setPending(null) } }).catch(e => { if (!cancelled && epoch === generation.current) setError(operationErrorMessage(e)) })
    return () => { cancelled = true }
  }, [attempt])
  async function change(subject: string, active: boolean): Promise<void> {
    if (!state || saving) return
    const input = pending?.subject === subject && pending.active === active ? pending : { requestId: crypto.randomUUID(), expectedRevision: state.revision, subject, active }
    setPending(input); setSaving(true); setError(null)
    try { const saved = await window.api.reminders.designate(input); generation.current++; setState(saved); setPending(null) }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  return <section className="rounded-md border p-4">
    <h3>Reminder Maintainers</h3>
    <p className="text-sm text-muted-foreground">Only Avishka appoints or removes this capability. Kit review and ordinary account management are separate.</p>
    {error && <p role="alert">{error}</p>}
    <Button variant="outline" disabled={saving} onClick={() => setAttempt(a => a + 1)}>Refresh reminder authority</Button>
    {state && (!state.configured ? <p>Reminder authority is not configured.</p> : state.canAppoint ? <>
      <Label htmlFor="reminder-account">Reminder maintainer account</Label>
      <select id="reminder-account" disabled={saving} value={selected} onChange={e => setSelected(e.target.value)}><option value="">Choose staff</option>{users.filter(u => !u.disabled && !state.maintainers.includes(u.id)).map(u => <option key={u.id} value={u.id}>{u.email}</option>)}</select>
      <Button disabled={saving || !selected} onClick={() => change(selected,true)}>Appoint reminder maintainer</Button>
      {state.maintainers.map(subject => <div key={subject}><span>{users.find(u => u.id === subject)?.email ?? 'Unavailable staff account'}</span><Button disabled={saving} onClick={() => change(subject,false)}>Remove reminder maintainer {users.find(u => u.id === subject)?.email ?? ''}</Button></div>)}
    </> : <p>{state.canMaintain ? 'You may maintain insurance and inspection records.' : 'You do not have reminder maintenance authority.'}</p>)}
  </section>
}
