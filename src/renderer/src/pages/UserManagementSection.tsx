import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { operationErrorMessage } from '@/lib/errors'
import { Ban, CircleCheck, KeyRound, Trash2, UserPlus, Users } from 'lucide-react'
import type { AppUser } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'

/**
 * Account management uses protected IPC and independently authenticated service operations.
 * The legacy token parameter never grants authority to an unbound desktop caller.
 */
export function UserManagementSection({
  token,
  currentEmail
}: {
  token: string
  currentEmail: string | null
}): React.JSX.Element {
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [newEmail, setNewEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [creating, setCreating] = useState(false)

  // Reset-password dialog
  const [pwUser, setPwUser] = useState<AppUser | null>(null)
  const [pwValue, setPwValue] = useState('')
  const [pwSaving, setPwSaving] = useState(false)

  async function load(): Promise<void> {
    setLoading(true)
    try {
      setUsers(await window.api.users.list(token))
      setLoadError(null)
    } catch (err) {
      setLoadError(operationErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleCreate(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!newEmail.trim() || newPassword.length < 8) return
    setCreating(true)
    setError(null)
    try {
      const created = await window.api.users.create(token, {
        email: newEmail.trim(),
        password: newPassword
      })
      toast.success('User created', { description: created.email })
      setNewEmail('')
      setNewPassword('')
      await load()
    } catch (err) {
      const message = operationErrorMessage(err)
      setError(message)
      toast.error('Could not create user', { description: message })
    } finally {
      setCreating(false)
    }
  }

  async function handleDelete(user: AppUser): Promise<void> {
    if (!confirm(`Remove ${user.email}? They will immediately lose access to the app.`)) return
    setError(null)
    try {
      await window.api.users.delete(token, user.id)
      toast.success('User removed', { description: user.email })
      await load()
    } catch (err) {
      const message = operationErrorMessage(err)
      setError(message)
      toast.error('Could not remove user', { description: message })
    }
  }

  async function handleToggleDisabled(user: AppUser): Promise<void> {
    const next = !user.disabled
    const verb = next ? 'Disable' : 'Enable'
    if (next && !confirm(`Disable ${user.email}? They will be signed out and unable to sign in until re-enabled.`)) {
      return
    }
    setError(null)
    try {
      await window.api.users.setDisabled(token, user.id, next)
      toast.success(`User ${next ? 'disabled' : 'enabled'}`, { description: user.email })
      await load()
    } catch (err) {
      const message = operationErrorMessage(err)
      setError(message)
      toast.error(`Could not ${verb.toLowerCase()} user`, { description: message })
    }
  }

  async function handleSetPassword(): Promise<void> {
    if (!pwUser || pwValue.length < 8) return
    setPwSaving(true)
    try {
      await window.api.users.setPassword(token, pwUser.id, pwValue)
      toast.success('Password updated', { description: pwUser.email })
      setPwUser(null)
      setPwValue('')
    } catch (err) {
      toast.error('Could not update password', {
        description: operationErrorMessage(err)
      })
    } finally {
      setPwSaving(false)
    }
  }

  return (
    <div className="rounded-md border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Users size={16} strokeWidth={1.5} className="text-muted-foreground" />
          User Management
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Create, disable, or remove people who can sign in. New users can sign in immediately with
          the email and password you set here.
        </p>
      </div>

      {/* Create user */}
      <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3 border-b border-border px-4 py-3">
        <div className="flex flex-1 flex-col gap-1" style={{ minWidth: 200 }}>
          <Label htmlFor="new-user-email">Email</Label>
          <Input
            id="new-user-email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="person@company.com"
            required
          />
        </div>
        <div className="flex flex-1 flex-col gap-1" style={{ minWidth: 200 }}>
          <Label htmlFor="new-user-password">Temporary password</Label>
          <Input
            id="new-user-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 8 characters"
            minLength={8}
            required
          />
        </div>
        <Button type="submit" disabled={creating || !newEmail.trim() || newPassword.length < 8}>
          <UserPlus size={14} strokeWidth={1.5} /> {creating ? 'Creating…' : 'Add user'}
        </Button>
      </form>

      {error && <div role="alert" className="border-b border-border px-4 py-2 text-sm text-destructive">{error}</div>}

      {/* User list */}
      <div className="px-4 py-3">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading users…</p>
        ) : loadError ? (
          <div role="alert" className="text-sm text-destructive">
            <p>{loadError}</p>
            <Button variant="outline" size="sm" onClick={() => load()}>Retry users</Button>
          </div>
        ) : users.length === 0 ? (
          <p className="text-sm text-muted-foreground">No users found.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {users.map((user) => {
              const isSelf = currentEmail?.toLowerCase() === user.email.toLowerCase()
              const isLastUser = users.length <= 1
              return (
                <div
                  key={user.id}
                  className="group flex items-center justify-between rounded-md border border-border px-3 py-2 transition-colors duration-150 hover:bg-secondary"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      <span className={`truncate ${user.disabled ? 'text-muted-foreground line-through' : ''}`}>
                        {user.email}
                      </span>
                      {isSelf && <span className="text-[11px] text-muted-foreground">(you)</span>}
                      {user.disabled && (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-warning-surface px-1.5 py-0.5 text-[11px] font-medium text-warning">
                          <Ban size={11} strokeWidth={1.5} /> Disabled
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {user.lastSignInAt
                        ? `Last sign-in ${new Date(user.lastSignInAt).toLocaleString()}`
                        : 'Never signed in'}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-foreground"
                      title={`Reset password for ${user.email}`}
                      onClick={() => {
                        setPwUser(user)
                        setPwValue('')
                      }}
                    >
                      <KeyRound size={14} strokeWidth={1.5} />
                    </Button>
                    {/* Disabling yourself or the only account would lock people
                        out — guard both. */}
                    {!isSelf && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-warning"
                        title={user.disabled ? `Enable ${user.email}` : `Disable ${user.email}`}
                        onClick={() => handleToggleDisabled(user)}
                      >
                        {user.disabled ? (
                          <CircleCheck size={14} strokeWidth={1.5} />
                        ) : (
                          <Ban size={14} strokeWidth={1.5} />
                        )}
                      </Button>
                    )}
                    {!isSelf && !isLastUser && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        title={`Remove ${user.email}`}
                        onClick={() => handleDelete(user)}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Reset-password dialog */}
      <Dialog open={!!pwUser} onOpenChange={(open) => !open && setPwUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              Set a new password for {pwUser?.email}. They can sign in with it immediately.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            <Label htmlFor="reset-password">New password</Label>
            <Input
              id="reset-password"
              type="password"
              value={pwValue}
              onChange={(e) => setPwValue(e.target.value)}
              placeholder="At least 8 characters"
              minLength={8}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwUser(null)} disabled={pwSaving}>
              Cancel
            </Button>
            <Button onClick={handleSetPassword} disabled={pwSaving || pwValue.length < 8}>
              {pwSaving ? 'Saving…' : 'Set password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
