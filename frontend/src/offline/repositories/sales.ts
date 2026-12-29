import { installationId, localItems, ownership } from '../ownership'
import { db } from '../database'
import { type Data, record, stockKey, units } from '@/types/domain'
import { type Sale, postsStock, postings } from '@/features/sales/transactions'
import { type Line } from '@/features/taxation/calculation'
import type { QueueItem } from '../types'
export function project(base: Data, pending: QueueItem[], operator?: string) {
  const d = { ...base }
  for (const { sale, payments } of localItems(pending, installationId(base))) {
    if (d.sales.some((r) => r.id === sale.id)) continue
    if (!operator || sale.operator === operator) {
      d.sales = [sale, ...d.sales]
      d.payments = [...payments, ...d.payments]
    }
    if (postsStock(sale))
      for (const l of JSON.parse(sale.lines) as Line[]) {
        const location = sale.location,
          product = l.product,
          id = stockKey(location, product)
        const qty = units(d, location, product) - l.qty
        d.stock = [
          ...d.stock.filter((s) => s.id !== id),
          record({ location, product, qty: String(qty) }, id),
        ]
      }
  }
  return d
}
export async function cacheCatalog(data: Data) {
  const tables = [
    db.products,
    db.categories,
    db.stockBalances,
    db.posShifts,
    db.customers,
    db.productVariants,
    db.priceLists,
    db.taxRates,
    db.terminalSettings,
    db.syncQueue,
  ]
  await db.transaction('rw', tables, async () => {
    const pending = await db.syncQueue.toArray()
    for (const p of localItems(pending, installationId(data))) {
      if (!p.branch) await db.syncQueue.update(p.id, ownership(data, p.sale))
    }
    const d = project(data, pending)
    await db.products.bulkPut(d.products)
    await db.productVariants.bulkPut(d.products.filter((p) => p.parent || p.variant))
    await db.categories.bulkPut(d.categories)
    await db.stockBalances.bulkPut(d.stock)
    await db.customers.clear()
    await db.posShifts.clear()
    await db.priceLists.bulkPut(
      d.products.map((p) => record({ retail: p.price, wholesale: p.wholesale || p.price }, p.id)),
    )
    await db.taxRates.bulkPut(
      [...new Set(d.products.map((p) => p.gst))].map((rate) => record({ name: rate }, rate)),
    )
    if (d.settings[0])
      await db.terminalSettings.put({
        id: 'business',
        value: JSON.stringify({ id: d.settings[0].id, installation: installationId(d) }),
      })
  })
}
export async function persistSale(base: Data, order: Sale, cartKey: string) {
  const { sale, payments } = order
  return db.transaction(
    'rw',
    [db.sales, db.payments, db.syncQueue, db.invoiceSequences, db.stockBalances, db.carts],
    async () => {
      const existing = await db.sales.get(sale.id)
      if (existing) throw Error('Transaction already recorded.')
      const pending = await db.syncQueue.toArray()
      const projected = project(base, pending)
      const changes = postings(projected, order)
      for (const { resource, row } of changes)
        if (resource === 'stock') {
          const cached = await db.stockBalances.get(row.id)
          if (cached && Number(cached.qty) < units(projected, row.location, row.product))
            throw Error('Stock changed on this terminal. Refresh before selling.')
          await db.stockBalances.put(row)
        }
      const id = sale.location,
        value = ((await db.invoiceSequences.get(id))?.value || 0) + 1
      await db.invoiceSequences.put({ id, value })
      const saved = { ...sale, sequence: String(value) }
      await db.sales.add(saved)
      await db.payments.bulkAdd(payments)
      await db.syncQueue.add({
        id: sale.id,
        ...ownership(base, sale),
        sale: saved,
        payments,
        status: 'pending',
        attempts: 0,
        next: 0,
        error: '',
        created: Date.now(),
      })
      const state = await db.carts.get(cartKey)
      if (state?.cart.id === sale.id)
        await db.carts.put({
          ...state,
          cart: {
            ...state.cart,
            id: crypto.randomUUID(),
            items: [],
            coupon: '',
            discount: '',
            customer: '',
          },
        })
      return saved
    },
  )
}
