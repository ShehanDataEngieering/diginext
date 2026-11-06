import { withReminderAccountAction, type ReminderAuthorityConfig } from './reminderAuthority'
import type { IncomingMessage } from 'node:http'
import type { ServiceOperation } from './operation'
import { createUserManagement, type UserManagementConfig } from './userManagement'
import { readJson, RequestError } from './request'

export function resolveUserOperation(request: IncomingMessage, config?: UserManagementConfig, reminders?: ReminderAuthorityConfig): ServiceOperation | null {
  const path = request.url?.split('?')[0] ?? '/'
  const match = /^\/v1\/users\/([a-f0-9-]{36})(?:\/(password|disabled))?$/.exec(path)
  const list = path === '/v1/users' && request.method === 'GET'
  const create = path === '/v1/users' && request.method === 'POST'
  const remove = !!match && !match[2] && request.method === 'DELETE'
  const update = !!match?.[2] && request.method === 'PATCH'
  if (!list && !create && !remove && !update) return null
  return { kind: 'users', successStatus: create ? 201 : 200, execute: async (db, _actor, principal) => {
    // This closure runs only after independent service authentication, before body parsing.
    if (!config) throw new Error('Account management is not configured.')
    const users = createUserManagement(config)
    if (list) return users.listUsers()
    const guarded = <T>(action: () => Promise<T>, unavailable?: boolean) => withReminderAccountAction(db, reminders, principal, { issuer: new URL('/auth/v1', config.url).href, subject: match![1] }, action, unavailable)
    if (remove) return guarded(() => users.deleteUser(match![1]), true)
    const body = await readJson(request)
    if (!body || typeof body !== 'object') throw new RequestError('Enter account details.')
    if (create) {
      if (!('email' in body) || typeof body.email !== 'string' || !('password' in body) || typeof body.password !== 'string') throw new RequestError('Enter email and password.')
      return users.createUser(body.email, body.password)
    }
    if (match![2] === 'password') {
      if (!('password' in body) || typeof body.password !== 'string') throw new RequestError('Enter a password.')
      const password = body.password
      return guarded(() => users.setUserPassword(match![1], password))
    }
    if (!('disabled' in body) || typeof body.disabled !== 'boolean') throw new RequestError('Choose whether to disable the account.')
    const disabled = body.disabled
    return guarded(() => users.setUserDisabled(match![1], disabled), disabled)
  } }
}
