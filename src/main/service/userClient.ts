import type { AppUser, CreateUserInput } from '../../shared/ipc'
import { requestInventory } from './inventoryClient'

function readUser(value: unknown): AppUser {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' ||
      !('email' in value) || typeof value.email !== 'string' || !('createdAt' in value) || typeof value.createdAt !== 'string' ||
      !('lastSignInAt' in value) || !(value.lastSignInAt === null || typeof value.lastSignInAt === 'string') ||
      !('isAdmin' in value) || typeof value.isAdmin !== 'boolean' || !('disabled' in value) || typeof value.disabled !== 'boolean') {
    throw new Error('Inventory service returned an invalid account. Try again.')
  }
  return { id: value.id, email: value.email, createdAt: value.createdAt, lastSignInAt: value.lastSignInAt, isAdmin: value.isAdmin, disabled: value.disabled }
}
const path = (id: string) => `/v1/users/${encodeURIComponent(id)}`
export async function listUsers(token: string): Promise<AppUser[]> {
  const users = await requestInventory(token, '/v1/users')
  if (!Array.isArray(users)) throw new Error('Inventory service returned an invalid account list. Try again.')
  return users.map(readUser)
}
export async function createUser(token: string, input: CreateUserInput): Promise<AppUser> {
  return readUser(await requestInventory(token, '/v1/users', 'POST', input))
}
export async function deleteUser(token: string, id: string): Promise<void> {
  if (await requestInventory(token, path(id), 'DELETE') !== null) throw new Error('Inventory service did not confirm account deletion. Refresh and try again.')
}
async function update(token: string, id: string, action: string, input: unknown): Promise<AppUser> {
  const user = readUser(await requestInventory(token, `${path(id)}/${action}`, 'PATCH', input))
  if (user.id !== id) throw new Error('Inventory service returned a different account. Refresh and try again.')
  return user
}
export const setUserPassword = (token: string, id: string, password: string): Promise<AppUser> => update(token, id, 'password', { password })
export const setUserDisabled = (token: string, id: string, disabled: boolean): Promise<AppUser> => update(token, id, 'disabled', { disabled })
