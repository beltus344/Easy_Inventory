import 'fake-indexeddb/auto'
import { it, expect, beforeEach } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { db } from '@/offline/database'
import { persistSale, cacheCatalog, project } from '@/offline/repositories/sales'
import { emptyCart } from '@/features/taxation/calculation'
import { buildSale } from '@/features/sales/transactions'
import { flush } from '@/offline/sync/send'
const data = seed(),
  cart = { ...emptyCart(), items: [{ product: 'p0', qty: 2 }] },
  sale = buildSale(data, cart, 'u6', 'b1', 'shift', 'Cash', '')
beforeEach(async () => {
  await db.delete()
  await db.open()
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
})
it('persists once, keeps pending deltas across refresh and retries until exact ack', async () => {
  await persistSale(data, sale, 'key')
  await expect(persistSale(data, sale, 'key')).rejects.toThrow()
  await cacheCatalog(data)
  expect((await db.stockBalances.get('b1:p0'))?.qty).toBe('22')
  expect(await db.sales.count()).toBe(1)
  const workspace = project(data, await db.syncQueue.toArray())
  await flush(
    'u6',
    () => {},
    false,
    async () => ({ accepted: 'wrong', workspace }),
  )
  expect((await db.syncQueue.get(cart.id))?.attempts).toBe(1)
  await flush(
    'u6',
    () => {},
    true,
    async () => ({ accepted: cart.id, workspace }),
  )
  expect(await db.syncQueue.count()).toBe(0)
  expect((await db.stockBalances.get('b1:p0'))?.qty).toBe('22')
})
it('rolls back stock, sale and sequence when payment insert fails', async () => {
  await db.payments.add(sale.payments[0])
  await expect(persistSale(data, sale, 'key')).rejects.toThrow()
  expect(await db.sales.count()).toBe(0)
  expect(await db.stockBalances.count()).toBe(0)
  expect(await db.invoiceSequences.count()).toBe(0)
  expect(await db.syncQueue.count()).toBe(0)
})
it('retains a conflict and requires manual retry', async () => {
  await persistSale(data, sale, 'key')
  let calls = 0
  const send = async () => {
    calls++
    throw { isAxiosError: true, response: { status: 409, data: { detail: 'Check stock' } } }
  }
  await flush('u6', () => {}, false, send)
  expect((await db.syncQueue.get(cart.id))?.status).toBe('conflict')
  await db.syncQueue.update(cart.id, { next: 0 })
  await flush('u6', () => {}, false, send)
  expect(calls).toBe(1)
  await flush('u6', () => {}, true, send)
  expect(calls).toBe(2)
  expect(await db.syncQueue.count()).toBe(1)
})
