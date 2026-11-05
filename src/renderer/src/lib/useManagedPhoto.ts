import { useEffect, useState } from 'react'
import { operationErrorMessage } from './errors'

/** One managed reference, with cancellation and visible failure/retry state. */
export function useManagedPhoto(reference: string | null) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    setUrl(null)
    setError(null)
    if (!reference) return
    window.api.photos.read(reference).then((url) => {
      if (!cancelled) setUrl(url)
    }).catch((error) => {
      if (!cancelled) setError(operationErrorMessage(error))
    })
    return () => { cancelled = true }
  }, [reference, attempt])
  return { url, error, retry: () => setAttempt((value) => value + 1) }
}
