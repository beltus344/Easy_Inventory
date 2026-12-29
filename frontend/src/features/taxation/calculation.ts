import { type Data, type Row } from '@/types/domain'
export interface Item {
  product: string
  qty: number
  override?: number
}
export interface Line extends Item {
  sku?: string
  discount?: number
  name: string
  price: number
  hsn: string
  gst: number
  tax: number
  amount: number
}
export interface Cart {
  items: Item[]
  customer: string
  discount: string
  coupon: string
  taxMode: string
  region: string
  kind: string
  id: string
}
export const emptyCart = (taxMode = 'Inclusive', kind = 'Sales receipt'): Cart => ({
  items: [],
  customer: '',
  discount: '',
  coupon: '',
  taxMode,
  region: 'Local',
  kind,
  id: crypto.randomUUID(),
})
export function priceFor(p: Row, customer?: Row) {
  return Number(customer?.pricing === 'Wholesale' && p.wholesale ? p.wholesale : p.price)
}
export function calculate(d: Data, c: Cart) {
  if (!['Inclusive', 'Exclusive'].includes(c.taxMode) || !['Local', 'Interstate'].includes(c.region))
    throw Error('Check tax mode and region.')
  if (c.customer && !d.customers.some((r) => r.id === c.customer))
    throw Error('Select an available customer.')
  const customer = d.customers.find((r) => r.id === c.customer),
    settings = d.settings[0]
  const coupon = c.coupon.trim().toUpperCase()
  const invalidCoupon = !!coupon && coupon !== settings?.coupon?.toUpperCase()
  const rate =
    Number(c.discount || 0) +
    Number(customer?.discount || 0) +
    (coupon && !invalidCoupon ? Number(settings.discount || 0) : 0)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100)
    throw Error('Total discount must be between 0 and 100%.')
  let gross = 0,
    discount = 0,
    cost = 0,
    amount = 0,
    tax = 0
  const lines: Line[] = c.items.map((item) => {
    const p = d.products.find((r) => r.id === item.product)
    if (!p || p.status === 'Archived') throw Error('Unavailable product. Remove it from the cart.')
    const price = item.override ?? priceFor(p, customer),
      base = price * item.qty
    if (!Number.isSafeInteger(base) || base < 0 || !Number.isInteger(item.qty) || item.qty < 1)
      throw Error('Invalid price or quantity.')
    const deduction = Math.round((base * rate) / 100),
      net = base - deduction,
      gst = c.kind === 'Normal invoice' ? 0 : Number(p.gst)
    if (!p.gst || ![0, 5, 12, 18, 28].includes(gst)) throw Error('Check the GST rate for ' + p.name)
    const inclusive = c.taxMode === 'Inclusive'
    const lineTax = Math.round((net * gst) / (inclusive ? 100 + gst : 100)),
      lineAmount = net + (inclusive ? 0 : lineTax)
    gross += base
    discount += deduction
    tax += lineTax
    amount += lineAmount
    cost += Number(p.cost) * item.qty
    return {
      ...item,
      sku: p.sku,
      discount: deduction,
      name: [p.name, p.variant].filter(Boolean).join(' '),
      price,
      gst,
      tax: lineTax,
      amount: lineAmount,
      hsn: p.hsn || '',
    }
  })
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(cost)) throw Error('Amount is too large.')
  return { lines, amount, tax, cost, gross, discount, invalidCoupon }
}
export const splitTax = (tax: number, region: string) =>
  region === 'Interstate'
    ? { IGST: tax }
    : { CGST: Math.trunc(tax / 2), SGST: tax - Math.trunc(tax / 2) }

export function gstSummary(sales: Row[], bills: Row[]) {
  const tax = (rows: Row[]) =>
    rows.reduce((n, r) => {
      if (!Number.isSafeInteger(Number(r.tax))) throw Error('Invalid tax value on ' + r.name)
      return n + Number(r.tax)
    }, 0)
  const output = tax(sales),
    input = tax(bills)
  return { output, input, net: output - input }
}
