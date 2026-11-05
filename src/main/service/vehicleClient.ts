import type { Vehicle, VehicleInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'

function readVehicle(value: unknown): Vehicle {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'number' || !Number.isSafeInteger(value.id) || value.id <= 0 ||
      !('registrationNumber' in value) || typeof value.registrationNumber !== 'string' || !value.registrationNumber.trim() ||
      !('vehicleType' in value) || typeof value.vehicleType !== 'string' || !value.vehicleType.trim() ||
      !('owner' in value) || typeof value.owner !== 'string' || !value.owner.trim()) {
    throw new Error('Inventory service returned an invalid vehicle record. Try again.')
  }
  return { id: value.id, registrationNumber: value.registrationNumber, vehicleType: value.vehicleType, owner: value.owner }
}

export async function listVehicles(token: string): Promise<Vehicle[]> {
  const rows = await requestInventory(token, '/v1/vehicles')
  if (!Array.isArray(rows)) throw new Error('Inventory service returned an invalid vehicle list. Try again.')
  return rows.map(readVehicle)
}

export async function createVehicle(token: string, input: VehicleInput): Promise<Vehicle> {
  return readVehicle(await requestInventory(token, '/v1/vehicles', 'POST', input))
}

export async function getVehicle(token: string, id: number): Promise<Vehicle> {
  const vehicle = readVehicle(await requestInventory(token, `/v1/vehicles/${encodeURIComponent(String(id))}`))
  if (vehicle.id !== id) throw new Error('Inventory service returned a different vehicle. Return to Vehicles and try again.')
  return vehicle
}
