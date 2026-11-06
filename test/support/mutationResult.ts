import type { SpawnSyncReturns } from 'node:child_process'

/** A failed test counts only when the intended assertion fails without infrastructure failure. */
export function classifyMutation(result: SpawnSyncReturns<string>, failureCriterion: string, termination?: { error: string | null; signal: string | null; status: number | null }): 'killed' | 'survived' | 'timed-out' | 'invalid' {
  if (termination?.error === 'ETIMEDOUT') return 'timed-out'
  if (termination && (termination.signal || termination.error || termination.status === null)) return 'invalid'
  if (result.signal) return 'invalid'
  const output = `${result.stdout}${result.stderr}`
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' || /testTimeoutFailure|ETIMEDOUT/.test(output)) return 'timed-out'
  if (/\bsignal:\s*['\"]?SIG[A-Z]+/.test(output)) return 'invalid'
  if (result.error || /ECONNRESET|ECONNREFUSED|ENOTFOUND|certificate verification|remaining connection slots|too many clients|53300/i.test(output)) return 'invalid'
  if (result.status === 0) return 'survived'
  return result.status === 1 && /ERR_ASSERTION|expect\(locator\).*failed/s.test(output) && output.includes(failureCriterion) ? 'killed' : 'invalid'
}
