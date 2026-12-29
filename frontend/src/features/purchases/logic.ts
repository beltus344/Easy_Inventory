import { type Data, type Row, change, record } from '@/types/domain'
import { move } from '@/features/inventory/stock'
import { today } from '@/utils/format'
export function purchase(r: Row) {
  const base = Number(r.price) * Number(r.qty),
    tax = Math.round((base * Number(r.gst)) / 100)
  if (!Number.isSafeInteger(base + tax) || base < 0) throw Error('Invalid purchase total.')
  return {
    ...r,
    tax: String(tax),
    amount: String(base + tax),
    status: r.kind === 'Purchase order' ? 'Ordered' : 'Received',
  }
}
export function receive(d: Data, r: Row) {
  if (r.status !== 'Ordered') throw Error('Already received.')
  return [
    change('purchases', {
      ...r,
      date: today(),
      kind: 'Purchase invoice',
      status: 'Received',
      ordered: r.date,
    }),
    ...move(d, r.location, r.product, +r.qty, 'Goods received', r.id),
  ]
}
export function reversePurchase(d: Data, r: Row) {
  if (r.kind !== 'Purchase invoice' || d.purchases.some((p) => p.original === r.id))
    throw Error('Purchase already returned.')
  const refund = record({
    name: 'Return · ' + r.name,
    kind: 'Purchase return',
    original: r.id,
    supplier: r.supplier,
    location: r.location,
    product: r.product,
    qty: String(-r.qty),
    status: 'Received',
    amount: String(-r.amount),
    tax: String(-r.tax),
  })
  return [
    change('purchases', refund),
    ...move(d, r.location, r.product, -Number(r.qty), 'Purchase return', r.id),
  ]
}
