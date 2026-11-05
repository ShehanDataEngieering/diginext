import type { DatabaseAdapter } from '../adapter'
import type { Vehicle, VehicleInput } from '../../../shared/ipc'

export function toVehicle(row: Record<string, unknown>): Vehicle {
  return { id: Number(row.id), registrationNumber: String(row.registration_number),
    vehicleType: String(row.vehicle_type), owner: String(row.owner) }
}

export async function listVehicles(db: DatabaseAdapter): Promise<Vehicle[]> {
  const { rows } = await db.query('SELECT id, registration_number, vehicle_type, owner FROM vehicles ORDER BY registration_number, id')
  return rows.map(toVehicle)
}

export async function getVehicle(db: DatabaseAdapter, id: number): Promise<Vehicle | null> {
  const row = await db.queryOne('SELECT id, registration_number, vehicle_type, owner FROM vehicles WHERE id = ?', [id])
  return row ? toVehicle(row) : null
}

export async function createVehicle(db: DatabaseAdapter, input: VehicleInput): Promise<Vehicle> {
  const result = await db.query(`INSERT INTO vehicles (registration_number, vehicle_type, owner)
    VALUES (?, ?, ?) RETURNING id, registration_number, vehicle_type, owner`,
    [input.registrationNumber, input.vehicleType, input.owner])
  if (!result.rows[0]) throw new Error('Vehicle was not saved.')
  return toVehicle(result.rows[0])
}
