import { type Data, type Row, change, record } from '@/types/domain'
import { move } from '@/features/inventory/stock'
import { checked, discountFor, taxFor } from '../taxation/precision'
import { today } from '@/utils/format'
export function purchase(r: Row) {
  if (
    !/^\d+$/.test(r.qty) ||
    !Number.isSafeInteger(+r.qty) ||
    +r.qty < 1 ||
    !/^\d+$/.test(r.price) ||
    !r.gst
  )
    throw Error('Check price, quantity and GST.')
  const gross = checked(+r.price * +r.qty),
    discount = discountFor(gross, r.discountRate || ''),
    base = gross - discount,
    tax = taxFor(base, Number(r.gst), false)
  if (!Number.isSafeInteger(base + tax) || base < 0) throw Error('Invalid purchase total.')
  return {
    ...r,
    discount: String(discount),
    tax: String(tax),
    amount: String(base + tax),
    status: r.kind === 'Purchase order' ? 'Ordered' : 'Received',
  }
}
function checkOrder(d: Data, r: Row) {
  const current = d.purchases.find((row) => row.id === r.id)
  if (
    r.kind !== 'Purchase order' ||
    r.status !== 'Ordered' ||
    (current &&
      (current.status !== 'Ordered' ||
        current.received !== r.received ||
        current.approvedBy !== r.approvedBy))
  )
    throw Error('Order changed or already received. Refresh before continuing.')
}
export function approveOrder(d: Data, r: Row, actor: string) {
  checkOrder(d, r)
  if (!actor || r.approvedBy) throw Error('Check order approval.')
  return change('purchases', { ...r, approvedBy: actor, approvedAt: new Date().toISOString() })
}
export function receivePart(d: Data, r: Row, quantity: string, actor: string) {
  checkOrder(d, r)
  const previous = Number(r.received || 0),
    qty = +quantity,
    received = previous + qty
  if (
    !actor ||
    !/^\d+$/.test(quantity) ||
    !Number.isSafeInteger(received) ||
    qty < 1 ||
    received > +r.qty
  )
    throw Error('Enter whole units up to the remaining order quantity.')
  const approved = r.approvedBy ? r : approveOrder(d, r, actor).row
  const product = d.products.find((p) => p.id === r.product)
  if (!product || product.status === 'Archived') throw Error('Check the ordered SKU before receiving.')
  const values = {
    ...approved,
    receivedBy: actor,
    receivedAt: new Date().toISOString(),
    batch: r.batch || product.batch || '',
    expiry: r.expiry || product.expiry || '',
  }
  if (!previous && received === +r.qty) return receive(d, values)
  const name = r.name + ' / receipt ' + (previous + 1) + '–' + received
  if (d.purchases.some((p) => p.name === name || (p.orderId === r.id && Number(p.before) === previous)))
    throw Error('This delivery is already recorded.')
  const invoice = purchase({
    ...values,
    id: crypto.randomUUID(),
    name,
    orderId: r.id,
    before: String(previous),
    kind: 'Purchase invoice',
    date: today(),
    ordered: r.date,
    qty: quantity,
  })
  return [
    change('purchases', {
      ...approved,
      received: String(received),
      status: received === +r.qty ? 'Complete' : 'Ordered',
    }),
    change('purchases', invoice),
    ...move(d, r.location, r.product, qty, 'Goods received', invoice.id),
  ]
}
export function receive(d: Data, r: Row) {
  if (
    r.status !== 'Ordered' ||
    Number(r.received || 0) > 0 ||
    d.purchases.some((p) => p.id === r.id && p.status !== 'Ordered')
  )
    throw Error('Already received.')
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
    supplierName: r.supplierName || '',
    productName: r.productName || '',
    siteName: r.siteName || '',
    batch: r.batch || '',
    expiry: r.expiry || '',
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
