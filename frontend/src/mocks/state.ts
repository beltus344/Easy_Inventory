import Dexie from 'dexie'
import type { Data } from '@/types/domain'
import type { Role, User } from '@/constants/access'
export const server = new Dexie('EasyInventoryMockService')
server.version(1).stores({ state: 'id' })
export const table = server.table<{ id: string; data: Data }, string>('state')
export function resolveAccount(u: User, d?: Data) {
  const employee = d?.employees.find((e) => e.id === u.id)
  if (!employee || u.role === 'Super Admin') return u
  if (employee.status === 'Inactive') return undefined
  const role = employee.role as Role,
    permissions = d?.settings[0]?.['role-' + role]
  return {
    ...u,
    role,
    name: employee.name,
    permissions: permissions ? JSON.parse(permissions) : undefined,
  } as User
}
