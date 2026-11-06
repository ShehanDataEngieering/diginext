import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Session } from '@supabase/supabase-js'
import type { ItemUnitWithDetails, PhoneAssignmentInput, Project, UnitHistory, ValuableUnit } from '../shared/ipc'
import { auth, request, ServiceFailure } from './api'
import { Camera } from './Camera'
import { KitMovement } from './KitMovement'
import { uploadPhoto } from './photoUpload'
import './style.css'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [projects, setProjects] = useState<Project[]>([]), [project, setProject] = useState('')
  const [camera, setCamera] = useState(false), [unit, setUnit] = useState<ItemUnitWithDetails | null>(null)
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  const [date, setDate] = useState(''), [order, setOrder] = useState(''), [person, setPerson] = useState('')
  const [confirmed, setConfirmed] = useState(false), [photo, setPhoto] = useState<File | null>(null)
  const [kit, setKit] = useState<ValuableUnit | null>(null), [kitLocked, setKitLocked] = useState(false)
  const pending = useRef<PhoneAssignmentInput | null>(null)
  const uploaded = useRef<string | null>(null)
  const generation = useRef(0)
  const activeUser = useRef<string | null>(null)
  const stop = useCallback(() => setCamera(false), [])
  const clear = () => { setUnit(null); setKit(null); setKitLocked(false); setConfirmed(false); setPhoto(null); pending.current = null; uploaded.current = null }
  const fail = (e: unknown) => { setMessage(e instanceof ServiceFailure ? e.message : 'Operation failed. Retry online.'); if (e instanceof ServiceFailure && e.status === 401) stop() }
  useEffect(() => {
    const acceptSession = (s: Session | null) => {
      const nextUser = s?.user.id ?? null
      if (activeUser.current !== nextUser) {
        generation.current++; activeUser.current = nextUser
        stop(); clear(); setProjects([]); setProject(''); setBusy(false)
      }
      setSession(s)
    }
    void auth.auth.getSession().then(({ data }) => acceptSession(data.session))
    const { data } = auth.auth.onAuthStateChange((_event, s) => acceptSession(s))
    return () => { generation.current++; data.subscription.unsubscribe() }
  }, [stop])
  const loadProjects = async () => {
    try { const rows = await request<Project[]>('projects'); setProjects(rows.filter(p => p.status === 'active')) }
    catch (e) { fail(e) }
  }
  useEffect(() => { if (session) void loadProjects() }, [session?.user.id])
  const scan = async (code: string) => {
    stop(); clear(); setBusy(true); setMessage('Looking up Serial/ID…')
    const current = generation.current
    try {
      const matches = await request<ItemUnitWithDetails[]>(`item-units?serialId=${encodeURIComponent(code)}`)
      if (current !== generation.current) return
      if (!matches.length) { setMessage('Asset not found. Skip and continue; register on desktop.'); return }
      if (matches.length !== 1 || matches[0].serialId !== code) throw new ServiceFailure(409, 'Identity conflict. Use desktop to resolve this Serial/ID.')
      const history = await request<UnitHistory>(`item-units/${matches[0].id}/history`)
      if (current !== generation.current) return
      if (history.unit.id !== matches[0].id || history.unit.serialId !== code) throw new ServiceFailure(409, 'Identity changed. Scan the current label again.')
      const states = await request<ValuableUnit[]>('valuable-units')
      if (current !== generation.current) return
      const state = states.find(s => s.history.unit.id === matches[0].id)
      if (!state || state.history.unit.serialId !== code) throw new ServiceFailure(409, 'Identity changed. Scan the current label again.')
      setKit(state.valuable ? state : null)
      setUnit(state.history.unit)
      setMessage(state.history.unit.status === 'Retired-Damaged' || state.history.unit.removedFromInventory ? 'Retired or removed unit. Use desktop.' : state.history.unit.assignedProjectId === Number(project) ? 'Already at selected project. No movement saved.' : 'Unit found. Check the movement details before saving.')
    } catch (e) { if (current === generation.current) fail(e) }
    finally { if (current === generation.current) setBusy(false) }
  }
  const save = async () => {
    if (!unit || busy) return
    if (unit.assignedProjectId !== null && !confirmed) { setMessage('Confirm the cross-project transfer first.'); return }
    setBusy(true); setMessage('Saving…')
    const current = generation.current
    try {
      if (!pending.current) {
        if (photo && !uploaded.current) {
          const reference = await uploadPhoto(photo)
          if (current !== generation.current) return
          uploaded.current = reference
        }
        if (current !== generation.current) return
        pending.current = { serialId: unit.serialId!, toProjectId: Number(project), optionalPhotoRef: uploaded.current,
          movement: { requestId: crypto.randomUUID(), expectedRevision: unit.movementRevision, fromProjectId: unit.assignedProjectId,
            eventDate: date, eventOrder: Number(order), assignedBy: { kind: 'name', name: person }, reason: '' } }
      }
      if (current !== generation.current) return
      const saved = await request<ItemUnitWithDetails>(`item-units/${unit.id}/assignment`, 'POST', pending.current)
      if (current !== generation.current) return
      if (saved.assignedProjectId !== Number(project) || saved.serialId !== unit.serialId || uploaded.current && !saved.photoRefs.includes(uploaded.current)) throw new ServiceFailure(0, 'Save outcome is unconfirmed. Retry the same save online.')
      setUnit(saved); pending.current = null; uploaded.current = null; setPhoto(null)
      setMessage('Assignment saved. Ready for next scan.')
    } catch (e) { if (current === generation.current) fail(e) }
    finally { if (current === generation.current) setBusy(false) }
  }
  const signOut = async () => {
    generation.current++; stop(); clear(); setBusy(false); setMessage('')
    setSession(null); setProjects([]); setProject('')
    await auth.auth.signOut({ scope: 'local' })
  }
  return <main><header><h1>Diginext scanning</h1><p>Scan existing Serial/IDs into a project</p></header>
    {!session ? <form onSubmit={async e => { e.preventDefault(); setBusy(true); setMessage(''); const { error } = await auth.auth.signInWithPassword({ email, password }); setPassword(''); setBusy(false); if (error) setMessage('Sign-in failed. Check credentials and internet connection.') }}>
      <label>Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label><button disabled={busy}>Sign in</button></form> : <>
      <p>Signed in as {session.user.email}</p><button onClick={() => void signOut()}>Sign out</button>
      <label>Destination project<select disabled={busy || camera || kitLocked || !!pending.current} value={project} onChange={e => { clear(); setMessage(''); setProject(e.target.value) }}><option value="">Select a project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {!projects.length && <button onClick={() => void loadProjects()}>Reload projects</button>}
      {project && <p>Selected project: {projects.find(p => p.id === Number(project))?.name}</p>}
      {!camera && <button disabled={!project || busy || kitLocked || !!pending.current} onClick={() => { clear(); setMessage(''); setCamera(true) }}>Start camera</button>}
      {camera && <Camera onCode={code => void scan(code)} onStop={stop} />}
      {unit && <section aria-label="Scanned unit"><h2>{unit.serialId}</h2><p>{unit.itemName}</p><p>Current project: {unit.projectName ?? 'Available'}</p>
      {kit && unit.status !== 'Retired-Damaged' && !unit.removedFromInventory && <KitMovement key={unit.id} state={kit} projectId={Number(project)} onSaved={saved => { setKit(saved); setUnit(saved.history.unit) }} onLock={setKitLocked} onBusy={setBusy} onError={fail} onMessage={setMessage} />}
      {!kit && unit.status !== 'Retired-Damaged' && !unit.removedFromInventory && unit.assignedProjectId !== Number(project) && <form onSubmit={e => { e.preventDefault(); void save() }}>
        <fieldset disabled={busy || !!pending.current}><label>Event date<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
        <label>Event order<input type="number" min="1" step="1" required value={order} onChange={e => setOrder(e.target.value)} /></label>
        <label>Assigned by name<input required value={person} onChange={e => setPerson(e.target.value)} /></label>
        <label>Optional condition photo<input type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/bmp" onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></label>
        {unit.assignedProjectId !== null && <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Confirm transfer from {unit.projectName} to {projects.find(p => p.id === Number(project))?.name}</label>}
        </fieldset><button disabled={busy}>{pending.current ? 'Retry same save' : 'Save assignment'}</button>
      </form>}
      {!kit && <button disabled={busy} onClick={async () => { if (pending.current) { try { const h = await request<UnitHistory>(`item-units/${unit.id}/history`); setUnit(h.unit); pending.current = null; setConfirmed(false); setMessage('Current assignment refreshed. Check details before a new save.') } catch (e) { fail(e) } } else { clear(); setMessage('Skipped. Ready for next scan.') } }}>Refresh / cancel</button>}</section>}
    </>}
    <p role="status" aria-live="polite">{message}</p><footer>Internet required. Quantity-only equipment and new registrations stay on desktop.</footer>
  </main>
}
createRoot(document.getElementById('root')!).render(<App />)
