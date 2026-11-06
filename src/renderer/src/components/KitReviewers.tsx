import { useEffect, useState } from 'react'
import type { AppUser, KitCapabilities } from '@shared/ipc'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { operationErrorMessage } from '@/lib/errors'

export function KitReviewers({ capabilities, onChange }: { capabilities: KitCapabilities; onChange: (value: KitCapabilities) => void }): React.JSX.Element {
  const [users, setUsers] = useState<AppUser[]>([])
  const [subject, setSubject] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { let current = true; window.api.users.list('').then((u) => { if (current) setUsers(u) }).catch((e) => { if (current) setError(operationErrorMessage(e)) }); return () => { current = false } }, [])
  async function save(designated: boolean): Promise<void> {
    setSaving(true); setError('')
    try { onChange(await window.api.kitReviewers.set({ requestId: crypto.randomUUID(), subject, designated, reason })); setReason('') }
    catch (e) { setError(operationErrorMessage(e)) } finally { setSaving(false) }
  }
  const choices = users.filter((u) => !u.disabled || capabilities.reviewers.some((r) => r.subject === u.id))
  const deleted = capabilities.reviewers.filter((r) => !users.some((u) => u.id === r.subject))
  return <section className="space-y-2 border p-3" aria-label="Kit reviewers"><h2>Kit reviewers</h2>
    <p>{capabilities.canReview ? 'You can maintain kit checklists and approve exceptions.' : 'A designated reviewer maintains checklists and approves incomplete-check exceptions.'}</p>
    <p>Designated reviewers: {capabilities.reviewers.map((r) => users.find((u) => u.id === r.subject)?.email ?? 'Unavailable staff account').join(', ') || 'None'}</p>
    {error && <p role="alert">{error}</p>}
    {capabilities.canAppoint && <fieldset disabled={saving} className="space-y-2"><legend>Reviewer appointment · Avishka only</legend>
      <label>Reviewer account <select aria-label="Reviewer account" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Choose staff</option>{choices.map((u) => <option value={u.id} key={u.id}>{u.email}{u.disabled ? ' · Disabled' : ''}</option>)}{deleted.map((r) => <option value={r.subject} key={r.subject}>Removed reviewer · {r.subject.slice(0, 8)}</option>)}</select></label>
      <label>Designation reason <Input aria-label="Designation reason" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <Button onClick={() => save(true)}>Appoint reviewer</Button> <Button variant="outline" onClick={() => save(false)}>Remove reviewer</Button>
    </fieldset>}
  </section>
}
