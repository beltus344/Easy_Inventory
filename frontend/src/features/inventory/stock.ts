import { change, record, stockKey, units, type Data, type Row, type Change } from '@/types/domain'
export function move(
  d: Data,
  location: string,
  product: string,
  delta: number,
  kind: string,
  ref = '',
  note = '',
): Change[] {
  const qty = units(d, location, product) + delta
  if (!location || !product || !Number.isSafeInteger(qty) || qty < 0)
    throw Error('Insufficient stock or invalid quantity.')
  const values = { location, product, qty: String(qty) }
  return [
    change('stock', record(values, stockKey(location, product))),
    change(
      'movements',
      record({ ...values, name: kind, delta: String(delta), ref, note, at: new Date().toISOString() }),
    ),
  ]
}
export function approve(d: Data, r: Row) {
  if (r.status !== 'Pending' || r.to === r.location) throw Error('Invalid transfer.')
  return [
    ...move(d, r.location, r.product, -Number(r.qty), 'Transfer out', r.id),
    ...move(d, r.to, r.product, +r.qty, 'Transfer in', r.id),
    change('transfers', { ...r, status: 'Approved' }),
  ]
}
