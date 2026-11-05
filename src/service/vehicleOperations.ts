import type { IncomingMessage } from 'node:http'
import { createVehicle, getVehicle, listVehicles } from '../main/db/repositories/vehicles'
import { readJson, readQueryId, RequestError } from './request'
import type { ServiceOperation } from './operation'

export async function resolveVehicleOperation(request: IncomingMessage): Promise<ServiceOperation | null> {
  const path = request.url?.split('?')[0] ?? '/'
  if (request.method === 'GET' && path === '/v1/vehicles') {
    return { kind: 'vehicles.list', successStatus: 200, execute: listVehicles }
  }
  if (request.method === 'POST' && path === '/v1/vehicles') {
    const body = await readJson(request)
    if (!body || typeof body !== 'object' || !('registrationNumber' in body) || typeof body.registrationNumber !== 'string' || !body.registrationNumber.trim() ||
        !('vehicleType' in body) || typeof body.vehicleType !== 'string' || !body.vehicleType.trim() ||
        !('owner' in body) || typeof body.owner !== 'string' || !body.owner.trim()) {
      throw new RequestError('Enter a registration number, vehicle type and owner.')
    }
    const input = { registrationNumber: body.registrationNumber.trim(), vehicleType: body.vehicleType.trim(), owner: body.owner.trim() }
    return { kind: 'vehicles.create', successStatus: 201, execute: (db) => createVehicle(db, input) }
  }
  const vehicle = /^\/v1\/vehicles\/([1-9]\d*)$/.exec(path)
  if (request.method === 'GET' && vehicle) {
    const id = readQueryId(vehicle[1])
    return { kind: 'vehicles.get', successStatus: 200, execute: async (db) => {
      const saved = await getVehicle(db, id)
      if (!saved) throw new RequestError('Vehicle not found. Return to Vehicles and try again.', 404)
      return saved
    } }
  }
  return null
}
