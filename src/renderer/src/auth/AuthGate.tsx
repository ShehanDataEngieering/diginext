import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, signOut } from './supabaseClient'
import diginextLogo from '../assets/diginext-logo.png'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type VerifyState = 'pending' | 'verified' | 'rejected'

export function AuthGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [session, setSession] = useState<Session | null>(null)
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setInitialized(true)
    })

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) void window.api.auth.clearSession()
      setSession(session)
      setInitialized(true)
    })

    return () => subscription.unsubscribe()
  }, [])

  if (!initialized) {
    return <CenteredMessage><p role="status" className="loading-status">Loading...</p></CenteredMessage>
  }

  if (!session) {
    return <SignInForm />
  }

  return (
    <MainProcessGate
      session={session}
      onReject={() => signOut()}
    >
      {children}
    </MainProcessGate>
  )
}

function SignInForm(): React.JSX.Element {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setError(error.message)
      setLoading(false)
    }
  }

  return (
    <CenteredMessage>
      <div className="w-full max-w-sm rounded-lg border bg-card p-8 text-card-foreground shadow-sm">
        <img src={diginextLogo} alt="Diginext Scandinavia" className="mx-auto mb-6 h-16 w-auto" />
        <h2 className="mb-6 text-page">Sign in to Inventory Manager</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-left text-label font-medium">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-left text-label font-medium">
              Password
            </label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? 'Signing in…' : 'Sign In'}
          </Button>
        </form>
      </div>
    </CenteredMessage>
  )
}

function MainProcessGate({
  session,
  onReject,
  children
}: {
  session: Session
  onReject: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const [state, setState] = useState<VerifyState>('pending')

  useEffect(() => {
    let cancelled = false

    async function verify(): Promise<void> {
      setState('pending')
      const verified = await window.api.auth.verifySession(session.access_token)
      if (!cancelled) setState(verified ? 'verified' : 'rejected')
    }

    verify()
    return () => {
      cancelled = true
    }
  }, [session.access_token])

  if (state === 'pending') {
    return (
      <CenteredMessage>
        <p role="status" className="loading-status">Checking your sign-in status...</p>
      </CenteredMessage>
    )
  }

  if (state === 'rejected') {
    return (
      <CenteredMessage>
        <h2>Access denied</h2>
        <p>Your account isn&apos;t authorized to use this app. Contact your administrator.</p>
        <Button onClick={onReject} variant="outline" className="mt-4">
          Sign out
        </Button>
      </CenteredMessage>
    )
  }

  return <>{children}</>
}

function CenteredMessage({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="auth-gate">
      <div className="auth-gate__panel">{children}</div>
    </div>
  )
}
