import { resolveKitCorrectionOperation } from './kitCorrectionOperations'
import { resolveKitReviewOperation } from './kitReviewOperations'
import { resolveReminderAuthorityOperation } from './reminderAuthorityOperations'
import { resolveDeadlineOperation } from './deadlineOperations'
import { rememberReminderOwner, type ReminderAuthorityConfig } from './reminderAuthority'
import { resolvePhoneAssignment } from './phoneAssignment'
import { resolveBillOriginalOperation } from './billOriginalOperations'
import { resolveBillContextOperation } from './billContextOperations'
import { resolveKitReviewerOperation } from './kitAuthority'
import type { ProviderPrincipal } from '../shared/ipc'
import { resolveValuableOperation } from './valuableOperations'
import { resolveMaintenanceOperation } from './maintenanceOperations'
import { createServer } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import { getVerifiedPrincipal, type SupabaseSessionConfig } from '../main/auth/verifySession'
import { resolveInventoryOperation } from './inventoryOperations'
import { resolveUnitStayOperation } from './unitStayOperations'
import { resolveVehicleStayOperation } from './vehicleStayOperations'
import { resolveVehicleOperation } from './vehicleOperations'
import { resolveWorkbookOperation } from './workbookOperations'
import { resolveHandoverOperation } from './handoverOperations'
import { resolveUserOperation } from './userOperations'
import type { UserManagementConfig } from './userManagement'
import { RequestError } from './request'
import { createPhotoStore, type PhotoStorageConfig } from './photoStore'
import { resolvePhotoOperation } from './photoOperations'
import { PhotoReferenceUnavailableError } from '../main/db/repositories/photoObjects'

interface InventoryServiceOptions {
  reminders?: ReminderAuthorityConfig
  kitAuthority?: ProviderPrincipal
  db: DatabaseAdapter
  auth: SupabaseSessionConfig
  now?: () => number
  storage?: PhotoStorageConfig
  accounts?: UserManagementConfig
}

/** One authentication and response boundary around complete inventory operations. */
export function createInventoryServer(options: InventoryServiceOptions) {
  const photos = options.storage ? createPhotoStore(options.storage) : undefined
  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (request, response) => {
    response.setHeader('Content-Type', 'application/json')
    response.setHeader('Cache-Control', 'no-store')
    try {
      const operation = resolveKitCorrectionOperation(request, options.now, options.accounts, photos)
        ?? resolveKitReviewOperation(request, options.now, options.accounts, options.kitAuthority, photos)
        ?? resolveReminderAuthorityOperation(request, options.reminders, options.accounts)
        ?? resolveDeadlineOperation(request, options.reminders, options.now, options.accounts)
        ?? resolvePhoneAssignment(request, options.accounts, options.now, photos)
        ?? resolveKitReviewerOperation(request, options.accounts, options.kitAuthority)
        ?? resolveValuableOperation(request, options.now, options.accounts, options.kitAuthority, photos)
        ?? resolveUserOperation(request, options.accounts, options.kitAuthority, options.reminders)
        ?? await resolvePhotoOperation(request, photos)
        ?? await resolveWorkbookOperation(request, photos, options.accounts, options.now)
        ?? await resolveHandoverOperation(request, options.accounts, options.now, photos)
        ?? resolveUnitStayOperation(request, options.now, options.accounts)
        ?? await resolveBillContextOperation(request, options.now)
        ?? await resolveVehicleStayOperation(request, options.accounts, options.now)
        ?? await resolveBillOriginalOperation(request, options.storage)
        ?? await resolveMaintenanceOperation(request, options.now)
        ?? await resolveVehicleOperation(request)
        ?? await resolveInventoryOperation(request, options.accounts, options.now)
      if (!operation) {
        response.writeHead(404).end(JSON.stringify({ error: 'Operation not found.' }))
        return
      }
      const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? ''
      const principal = await getVerifiedPrincipal(token, options.auth)
      if (!principal) {
        response.setHeader('WWW-Authenticate', 'Bearer')
        response.writeHead(401).end(JSON.stringify({ error: 'Sign in again to load inventory.' }))
        return
      }
      await rememberReminderOwner(options.db, options.reminders, principal)
      const result = await operation.execute(options.db, principal.email, principal)
      const payload = JSON.stringify(result)
      if (payload === undefined) throw new Error('Inventory operation returned no result.')
      response.writeHead(operation.successStatus).end(payload)
    } catch (error) {
      if (error instanceof PhotoReferenceUnavailableError) {
        response.writeHead(409).end(JSON.stringify({ error: error.message }))
        return
      }
      if (error instanceof RequestError) {
        response.writeHead(error.status).end(JSON.stringify({ error: error.message }))
        return
      }
      response.writeHead(503).end(JSON.stringify({ error: 'Inventory service is unavailable. Try again shortly.' }))
    }
  })
}
