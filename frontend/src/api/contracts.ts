import { rowSchema, validateRecords } from '@/types/models'
import { z } from 'zod'
import { roles, modules, type User } from '@/constants/access'
import { resources, type Data } from '@/types/domain'

const permission = z.union([
  z.enum(modules),
  z.literal('override'),
  z.templateLiteral(['write:', z.enum(modules)]),
])
const user = z.object({
  id: z.string().min(1),
  email: z.email(),
  role: z.enum(roles),
  name: z.string().min(1),
  permissions: z.array(permission).optional(),
  actions: z.array(z.string()).optional(),
})
const row = rowSchema
const arrays = z.record(z.enum(resources), z.array(row))
export function sessionUser(input: unknown, requirePermissions = false): User {
  const parsed = user.safeParse(input)
  if (!parsed.success || (requirePermissions && !parsed.data.permissions))
    throw Error('Invalid session response. Sign in again.')
  return parsed.data
}
export function workspace(input: unknown, previous = -1): Data {
  const { revision, ...collections } = z.object({ revision: z.int().nonnegative() }).loose().parse(input)
  if (revision < previous) throw Error('Older workspace received. Refresh before editing.')
  const parsed = arrays.safeParse(collections)
  if (!parsed.success) throw Error('Invalid workspace response. No changes applied.')
  const data = { ...parsed.data, revision }
  validateRecords(data)
  return data
}
export function announceRevision(revision: number) {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel('inventory-revisions')
  channel.postMessage(revision)
  channel.close()
}
