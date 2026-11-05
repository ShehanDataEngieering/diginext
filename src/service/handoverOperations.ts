import type { IncomingMessage } from 'node:http'
import { createHandover, getHandoversByProject, listHandovers } from '../main/db/repositories/handovers'
import type { ServiceOperation } from './operation'
import { readHandoverInput } from './handoverRequest'
import { readQueryId, RequestError } from './request'

export async function resolveHandoverOperation(request: IncomingMessage): Promise<ServiceOperation | null> {
  const [path, rawQuery = ''] = (request.url ?? '/').split('?')
  if (path !== '/v1/handovers') return null
  if (request.method === 'GET') {
    return { kind: 'handovers.list', successStatus: 200, execute: (db) => {
      const query = new URLSearchParams(rawQuery)
      return query.has('projectId') ? getHandoversByProject(db, readQueryId(query.get('projectId'))) : listHandovers(db)
    } }
  }
  if (request.method === 'POST') {
    return { kind: 'handovers.create', successStatus: 201, execute: async (db) => {
      const input = await readHandoverInput(request)
      try { return await createHandover(db, input) } catch (error) {
        if (error && typeof error === 'object' && 'code' in error) {
          if (error.code === '23505' && 'constraint' in error && error.constraint === 'idx_item_units_serial_id') {
            throw new RequestError('A duplicate Serial/ID was entered. Refresh the unit list and try again.', 409)
          }
          if (error.code === '23503') throw new RequestError('A selected project or unit has changed. Refresh the handover and try again.', 409)
        }
        throw error
      }
    } }
  }
  return null
}
