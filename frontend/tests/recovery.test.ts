import 'fake-indexeddb/auto'
import { it, expect, beforeEach } from 'vitest'
import { db } from '@/offline/database'
import { seed } from '@/mocks/fixtures/workspace'
import { buildSale } from '@/features/sales/transactions'
import { emptyCart } from '@/features/taxation/calculation'
import { cacheCatalog, persistSale } from '@/offline/repositories/sales'
import { clearCatalog } from '@/offline/privacy'
import { exportPending, restorePending, validateRecovery } from '@/offline/recovery'
const d = seed(),
  sale = buildSale(
    d,
    { ...emptyCart(), customer: 'cust0', items: [{ product: 'p0', qty: 1 }] },
    'u0',
    'b1',
    's',
    'Cash',
    '',
  )
beforeEach(async () => {
  await db.delete()
  await db.open()
  await persistSale(d, sale, 'key')
})
it('clears personal catalog data without losing transactions on logout', async () => {
  await cacheCatalog(d)
  expect(await db.customers.count()).toBe(0)
  await clearCatalog()
  expect(await db.products.count()).toBe(0)
  expect(await db.sales.count()).toBe(1)
  expect(await db.syncQueue.count()).toBe(1)
})
it('restores once into review and skips acknowledged and queued records', async () => {
  const file = await exportPending(d, 'u0')
  expect(JSON.stringify(file)).not.toContain(d.customers[0].phone)
  expect(await restorePending(file, d, 'u0')).toBe(0)
  await db.syncQueue.delete(sale.sale.id)
  expect(await restorePending(file, d, 'u0')).toBe(1)
  expect((await db.syncQueue.get(sale.sale.id))?.status).toBe('review')
  expect(await restorePending(file, d, 'u0')).toBe(0)
  await db.syncQueue.delete(sale.sale.id)
  await db.syncLogs.put({ id: 'ack:' + sale.sale.id, date: '', operator: 'u0', message: 'done' })
  expect(await restorePending(file, d, 'u0')).toBe(0)
})
it('rejects wrong actor, wrong format, unexpected data and inconsistent amounts', async () => {
  const file = await exportPending(d, 'u0')
  expect(() => validateRecovery(file, d, 'u6')).toThrow()
  expect(() => validateRecovery({ ...file, version: 2 }, d, 'u0')).toThrow()
  expect(() => validateRecovery({ ...file, token: 'x' }, d, 'u0')).toThrow()
  const bad = structuredClone(file)
  bad.items[0].sale.amount = '12'
  await expect(restorePending(bad, d, 'u0')).rejects.toThrow()
  expect(await db.syncQueue.count()).toBe(1)
})

it('rejects edits to tender scope, frozen discounts and external receipt images', async () => {
  const file = await exportPending(d, 'u0')
  const changed = structuredClone(file)
  changed.items[0].payments[0].channel = 'Outside drawer'
  expect(() => validateRecovery(changed, d, 'u0')).toThrow()
  const s = file.items[0].sale
  s.discount = '2000'
  expect(() => validateRecovery(file, d, 'u0')).toThrow()
  s.discount = '0'
  const snapshot = JSON.parse(s.snapshot)
  snapshot.business.image = 'https://invalid.example/logo.jpg'
  s.snapshot = JSON.stringify(snapshot)
  expect(() => validateRecovery(file, d, 'u0')).toThrow()
})
it('rebuilds stock once when restoring pending work from a file', async () => {
  const file = await exportPending(d, 'u0')
  await db.syncQueue.delete(sale.sale.id)
  await db.stockBalances.clear()
  expect(await restorePending(file, d, 'u0')).toBe(1)
  expect((await db.stockBalances.get('b1:p0'))?.qty).toBe('23')
  expect(await restorePending(file, d, 'u0')).toBe(0)
  expect((await db.stockBalances.get('b1:p0'))?.qty).toBe('23')
})
