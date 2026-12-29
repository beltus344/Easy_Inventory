import 'fake-indexeddb/auto'
import { it, expect, vi, beforeEach } from 'vitest'
import { db } from '@/offline/database'
import { seed } from '@/mocks/fixtures/workspace'
import { buildSale, postings } from '@/features/sales/transactions'
import { emptyCart } from '@/features/taxation/calculation'
import { persistSale, project } from '@/offline/repositories/sales'
import { flush } from '@/offline/sync/send'
import { unfinishedWork } from '@/offline/update'
import { claim } from '@/offline/sync/dispatch'
import { rememberTerminal, terminalId } from '@/offline/identity'
import { accounts } from '@/mocks/fixtures/users'
import { checkoutConflict } from '@/mocks/handlers/checkout'

const d = seed(),
  cart = { ...emptyCart(), items: [{ product: 'p0', qty: 1 }] },
  order = buildSale(d, cart, 'u0', 'w1', 's', 'Cash', ''),
  id = cart.id
beforeEach(async () => {
  await db.delete()
  await db.open()
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
})
it('rolls back all writes on quota failure at queue insertion', async () => {
  const spy = vi
    .spyOn(db.syncQueue, 'add')
    .mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  try {
    await expect(persistSale(d, order, 'c')).rejects.toThrow()
  } finally {
    spy.mockRestore()
  }
  for (const table of [db.stockBalances, db.sales, db.payments, db.invoiceSequences, db.syncQueue])
    expect(await table.count()).toBe(0)
})
it('defers updates while active, held or pending work exists', async () => {
  expect(await unfinishedWork()).toBe(false)
  await db.carts.put({ id: 'c', cart, held: [] })
  expect(await unfinishedWork()).toBe(true)
  await db.carts.put({ id: 'c', cart: emptyCart(), held: [cart] })
  expect(await unfinishedWork()).toBe(true)
  await db.carts.delete('c')
  await persistSale(d, order, 'c')
  expect(await unfinishedWork()).toBe(true)
})
it('retains a lost ACK, verifies a retry after reopening and applies once', async () => {
  await persistSale(d, order, 'c')
  const accepted = project(d, await db.syncQueue.toArray())
  const apply = vi.fn()
  await flush('u0', apply, true, async () => {
    throw Error('Network interrupted after commit')
  })
  db.close()
  await db.open()
  expect((await db.syncQueue.get(id))?.status).toBe('failed')
  const send = vi.fn(async () => ({ accepted: id, workspace: accepted }))
  await flush('u0', apply, true, send)
  await flush('u0', apply, true, send)
  expect(send).toHaveBeenCalledTimes(1)
  expect(apply).toHaveBeenCalledTimes(1)
  expect(await db.syncQueue.count()).toBe(0)
})
it('preserves location and original identity across switches', async () => {
  await persistSale(d, order, 'c')
  const terminal = terminalId()
  try {
    rememberTerminal('different')
    expect(await claim(id, 'u0', 'business', true)).toBeUndefined()
  } finally {
    rememberTerminal(terminal)
  }
  expect(await claim(id, 'u1', 'business', true)).toBeUndefined()
  expect(await claim(id, 'u0', 'elsewhere', true)).toBeUndefined()
  expect(await claim(id, 'u0', 'business', true)).toMatchObject({
    branch: 'b1',
    warehouse: 'w1',
    location: 'w1',
  })
})
it('reports stale prices and stock conflicts without discarding the issued sale', async () => {
  await persistSale(d, order, 'c')
  const changed = seed()
  changed.products[0].price = '1'
  expect(checkoutConflict(changed, order.sale, accounts[0])).toMatch(/Price/)
  changed.stock = []
  expect(() => postings(changed, order)).toThrow(/stock/)
  const send = vi.fn(async () => {
    throw { isAxiosError: true, response: { status: 409 } }
  })
  await flush('u0', () => {}, false, send)
  await flush('u0', () => {}, false, send)
  expect(send).toHaveBeenCalledTimes(1)
  expect(await db.syncQueue.get(id)).toMatchObject({
    status: 'conflict',
    id,
    sale: { lines: order.sale.lines },
  })
})
