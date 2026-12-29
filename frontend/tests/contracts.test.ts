import { expect, it } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { accounts } from '@/mocks/fixtures/users'
import { workspace, sessionUser } from '@/api/contracts'
it('rejects stale or structurally incomplete workspace responses', () => {
  const d = seed()
  expect(workspace(d)).toEqual(d)
  expect(() => workspace(d, 1)).toThrow(/Older/)
  expect(() => workspace({ ...d, sales: undefined })).toThrow()
  expect(() => workspace({ ...d, products: [{ id: 'x' }] })).toThrow()
})
it('validates resolved identity and explicit permissions', () => {
  const u = { ...accounts[0], permissions: ['write:inventory', 'profile'] }
  expect(sessionUser(u)).toEqual(u)
  expect(() => sessionUser({ ...u, permissions: ['unknown'] })).toThrow()
  expect(() => sessionUser({ ...u, role: 'Unrecognized' })).toThrow()
})

it('explains quota failures without prompting the cashier to erase pending work', async () => {
  const { message } = await import('@/api/interceptors')
  expect(message(new DOMException('Storage full', 'QuotaExceededError'))).toMatch(
    /Do not clear site data/,
  )
})
