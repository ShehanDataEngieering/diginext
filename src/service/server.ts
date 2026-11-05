import { createServer } from 'node:http'
import type { DatabaseAdapter } from '../main/db/adapter'
import { getDashboardRollup } from '../main/db/repositories/dashboard'
import { verifySession, type SupabaseSessionConfig } from '../main/auth/verifySession'

interface InventoryServiceOptions {
  db: DatabaseAdapter
  auth: SupabaseSessionConfig
}

/** The listener owner supplies persistence and owns startup/shutdown. */
export function createInventoryServer(options: InventoryServiceOptions) {
  return createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json')
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'GET' || request.url !== '/v1/dashboard') {
      response.writeHead(404).end(JSON.stringify({ error: 'Operation not found.' }))
      return
    }
    try {
      const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? ''
      if (!(await verifySession(token, options.auth))) {
        response.setHeader('WWW-Authenticate', 'Bearer')
        response.writeHead(401).end(JSON.stringify({ error: 'Sign in again to load inventory.' }))
        return
      }
      const dashboard = await getDashboardRollup(options.db)
      response.writeHead(200).end(JSON.stringify(dashboard))
    } catch {
      response.writeHead(503).end(JSON.stringify({ error: 'Inventory service is unavailable. Try again shortly.' }))
    }
  })
}
