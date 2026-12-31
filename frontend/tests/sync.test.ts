import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { it, expect, beforeEach, vi } from 'vitest'
import * as config from '@/config'
import { api } from '@/api/client'
import { db, InventoryDatabase } from '@/offline/database'
import { claim, complete, matches, failureStatus } from '@/offline/sync/dispatch'
import { persistSale, project } from '@/offline/repositories/sales'
import { acknowledge, flush } from '@/offline/sync/send'
import { seed } from '@/mocks/fixtures/workspace'
import { buildSale } from '@/features/sales/transactions'
import { emptyCart } from '@/features/taxation/calculation'
const d = seed(),
  order = buildSale(
    d,
    { ...emptyCart(), items: [{ product: 'p0', qty: 1 }] },
    'u0',
    'b1',
    's',
    'Cash',
    '',
  ),
  id = order.sale.id
beforeEach(async () => {
  await db.delete()
  await db.open()
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  await persistSale(d, order, 'key')
})
it('upgrades a v1 queue without dropping the original UUID, customer, cart or sale', async () => {
  const name = crypto.randomUUID(),
    old = new Dexie(name)
  old.version(1).stores({
    syncQueue: 'id,operator,status,next,created',
    sales: 'id,operator,location,date',
    carts: 'id',
    customers: 'id',
    terminalSettings: 'id',
    syncLogs: 'id,operator,date',
  })
  const pending = {
    ...order,
    id,
    operator: 'u0',
    created: 100,
    attempts: 2,
    status: 'conflict',
    next: 20,
    error: 'Review',
  }
  await old.table('syncQueue').add(pending)
  await old.table('sales').add(order.sale)
  await old.table('carts').add({ id: 'saved' })
  await old.table('customers').add(d.customers[0])
  old.close()
  const upgraded = new InventoryDatabase(name, 2)
  await upgraded.open()
  expect(upgraded.verno).toBe(2)
  expect(await upgraded.syncQueue.get(id)).toMatchObject({
    ...pending,
    installation: 'business',
    location: 'b1',
    shift: 's',
  })
  expect(await upgraded.sales.get(id)).toEqual(order.sale)
  expect(await upgraded.carts.count()).toBe(1)
  expect(await upgraded.customers.count()).toBe(1)
  await upgraded.delete()
})
it('fences concurrent dispatch and recovers expired leases across reopen', async () => {
  const acquired = await Promise.all([
    claim(id, 'u0', 'business', true),
    claim(id, 'u0', 'business', true),
  ])
  expect(acquired.filter(Boolean)).toHaveLength(1)
  db.close()
  await db.open()
  await db.syncQueue.update(id, { until: Date.now() - 1 })
  const second = await claim(id, 'u0', 'business', false)
  expect(second?.attempts).toBe(2)
  expect(await complete(acquired.find(Boolean)!, 'stale')).toBe(false)
  expect(await db.syncQueue.count()).toBe(1)
})
it('prevents duplicate sends and rejects changed content with equal amount', async () => {
  let sends = 0
  const data = project(d, await db.syncQueue.toArray())
  const send = async () => {
    sends++
    return { accepted: id, workspace: data }
  }
  await Promise.all([flush('u0', () => {}, true, send), flush('u0', () => {}, true, send)])
  expect(sends).toBe(1)
  expect(await db.syncQueue.count()).toBe(0)
  expect((await db.syncLogs.get('ack:' + id))?.ack).toBe(true)
  expect(matches({ ...order, sale: { ...data.sales[0], customer: 'other' } }, data)).toBe(false)
})
it('retains authentication failures for review and transient failures for retry', async () => {
  const failure = { isAxiosError: true, response: { status: 401 } }
  expect(failureStatus(failure)).toBe('review')
  expect(failureStatus(Error('Network'))).toBe('failed')
  await flush(
    'u0',
    () => {},
    false,
    async () => {
      throw failure
    },
  )
  expect((await db.syncQueue.get(id))?.status).toBe('review')
})

it('requires all original tenders but allows subsequent ledger collections', async () => {
  const pending = await db.syncQueue.get(id)
  const issued = project(d, [pending!])
  expect(matches({ ...pending!, payments: [] }, issued)).toBe(false)
  const collected = { ...order.payments[0], id: crypto.randomUUID(), at: new Date().toISOString() }
  expect(matches(pending!, { ...issued, payments: [...issued.payments, collected] })).toBe(true)
  expect(matches(pending!, { ...issued, payments: [] })).toBe(false)
  expect(matches({ ...pending!, payments: [] }, { ...issued, payments: [] })).toBe(false)
})

it('keeps historical mock records untouched when the app connects to Django', async () => {
  const mode = vi.spyOn(config, 'mock', 'get').mockReturnValue(false)
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('Unexpected upload'))
  try {
    const item = await db.syncQueue.get(id)
    expect(item).toBeDefined()
    await flush('u0', () => {}, true)
    await expect(acknowledge(item!)).rejects.toThrow(/Demo transactions/)
    expect(post).not.toHaveBeenCalled()
    expect(await db.syncQueue.get(id)).toEqual(item)
  } finally {
    mode.mockRestore()
    post.mockRestore()
  }
})
