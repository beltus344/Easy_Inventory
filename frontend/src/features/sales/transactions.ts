import { sellingSite } from '../pos/scanner'
import { issue } from '../billing/snapshot'
import { drawer, openShift } from '../payments/cash'
import { record, change, isSale, type Row, type Data, type Change } from '@/types/domain'
import { move } from '../inventory/stock'
import { calculate, type Cart, type Line } from '../taxation/calculation'
import { paise, today } from '@/utils/format'
export type Sale = { sale: Row; payments: Row[] }
export const documents = [
  'GST invoice',
  'Normal invoice',
  'Quotation',
  'Proforma invoice',
  'Credit note',
  'Debit note',
  'Sales receipt',
]
export const postsStock = (r: Row | Pick<Cart, 'kind'>) =>
  ['GST invoice', 'Normal invoice', 'Sales receipt', 'Refund'].includes(r.kind)
export const expiredForSale = (product: Row | undefined, day: string) =>
  !!product?.expiry && product.expiry < day

export function buildSale(
  d: Data,
  c: Cart,
  operator: string,
  location: string,
  shift: string,
  method: string,
  cash: string,
): Sale {
  if (!documents.includes(c.kind)) throw Error('Unknown document type.')
  const t = calculate(d, c)
  if (!sellingSite(d, location) || !c.items.length || t.invalidCoupon)
    throw Error('Check location, items and coupon.')
  if (postsStock(c)) {
    const day = today()
    for (const item of c.items) {
      const sku = d.products.find((p) => p.id === item.product)
      if (expiredForSale(sku, day)) throw Error(`${sku?.name} has expired. Remove it from the cart.`)
    }
  }
  const sign = c.kind === 'Credit note' ? -1 : 1
  const sale = record(
    {
      name: 'PROVISIONAL-' + (d.settings[0]?.prefix || 'INV') + '-' + c.id.slice(0, 8).toUpperCase(),
      ...drawer(operator, location, shift),
      kind: c.kind,
      customer: c.customer,
      lines: JSON.stringify(t.lines),
      taxMode: c.taxMode,
      region: c.region,
      amount: String(sign * t.amount),
      tax: String(sign * t.tax),
      discount: String(t.discount),
      cost: String(t.cost),
      at: new Date().toISOString(),
    },
    c.id,
  )
  if (!postsStock(sale)) sale.cost = '0'
  if (!isSale(sale)) return issue(d, sale, [])
  if ((method === 'On account' || c.kind.endsWith('note')) && !c.customer)
    throw Error('Select a customer for credit or debit.')
  if (method === 'On account' || c.kind.endsWith('note')) return issue(d, sale, [])
  if (!['Cash', 'UPI', 'Card', 'Split · Cash + UPI', 'Split · Cash + Card'].includes(method))
    throw Error('Select a supported tender.')
  const split = method.startsWith('Split'),
    first = split ? paise(cash) : t.amount
  if (split && (first <= 0 || first >= t.amount))
    throw Error('Cash portion must be between zero and the total.')
  const pay = (method: string, n: number) =>
    record({
      name: sale.name,
      method,
      amount: String(n),
      document: sale.id,
      customer: c.customer,
      ...drawer(operator, location, shift),
    })
  return issue(
    d,
    sale,
    split
      ? [pay('Cash', first), pay(method.endsWith('UPI') ? 'UPI' : 'Card', t.amount - first)]
      : [pay(method, first)],
  )
}
export function postings(d: Data, { sale, payments }: Sale): Change[] {
  if (d.sales.some((r) => r.id === sale.id)) throw Error('Transaction already recorded.')
  const lines: Line[] = JSON.parse(sale.lines)
  return [
    change('sales', sale),
    ...payments.map((p) => change('payments', p)),
    ...(postsStock(sale)
      ? lines.flatMap((l) =>
          move(
            d,
            sale.location,
            l.product,
            (sale.kind === 'Refund' ? 1 : -1) * l.qty,
            sale.kind,
            sale.id,
          ),
        )
      : []),
  ]
}
export function refund(d: Data, r: Row, operator: string, reason = 'Customer return') {
  if (!reason.trim()) throw Error('Return reason required.')
  if (!postsStock(r) || r.kind === 'Refund' || d.sales.some((s) => s.original === r.id))
    throw Error('Already refunded or invalid document.')
  const shift = openShift(d, operator, r.location)?.id || ''
  const sale = record({
    ...drawer(operator, r.location, shift),
    name: 'REF-' + r.name,
    kind: 'Refund',
    original: r.id,
    reason,
    ...(r.discount !== undefined ? { discount: r.discount } : {}),
    ...(r.taxMode ? { taxMode: r.taxMode } : {}),
    customer: r.customer,
    region: r.region,
    lines: r.lines,
    tax: String(-r.tax),
    amount: String(-r.amount),
    cost: String(-r.cost),
    at: new Date().toISOString(),
  })
  const payments = d.payments
    .filter((p) => p.document === r.id)
    .map((p) =>
      record({
        name: sale.name,
        ...drawer(operator, sale.location, shift),
        customer: r.customer,
        document: sale.id,
        method: p.method,
        amount: String(-p.amount),
      }),
    )
  return postings(d, issue(d, sale, payments))
}
