import type { VerifiedPrincipal } from '../main/auth/verifySession'
import type { DatabaseAdapter } from '../main/db/adapter'

/** Parsed application work; the HTTP boundary authorizes before executing it. */
export interface ServiceOperation {
  readonly kind: string
  readonly successStatus: 200 | 201
  execute(db: DatabaseAdapter, entryActor: string, principal?: VerifiedPrincipal): Promise<unknown>
}
