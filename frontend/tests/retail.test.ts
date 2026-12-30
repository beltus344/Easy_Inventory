import { it, expect } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { record, outstanding } from '@/types/domain'
import { calculate, emptyCart, splitTax } from '@/features/taxation/calculation'
import { today } from '@/utils/format'
import { buildSale, postings, refund } from '@/features/sales/transactions'
import { approveOrder, receivePart, purchase, reversePurchase } from '@/features/purchases/logic'
import { settlement } from '@/features/payments/cash'
const basket = { ...emptyCart(), items: [{ product: 'p0', qty: 1, override: 5000 }] }
it('rounds a half paise discount precisely and checks every rate before adding', () => {
  const d = seed()
  expect(calculate(d, { ...basket, discount: '0.57' }).discount).toBe(29)
  expect(() => calculate(d, { ...basket, coupon: 'SAVE10', discount: '-1' })).toThrow()
})
it('rejects duplicate product lines, unsupported tenders and unsafe gross amounts', () => {
  const d = seed()
  expect(() => calculate(d, { ...basket, items: [...basket.items, ...basket.items] })).toThrow()
  expect(() => buildSale(d, basket, 'u0', 'b1', 's', 'Split - unsupported', '1')).toThrow()
  expect(() =>
    calculate(d, {
      ...basket,
      discount: '100',
      items: ['p1', 'p2'].map((product) => ({ product, qty: 1, override: Number.MAX_SAFE_INTEGER })),
    }),
  ).toThrow()
})
it('retains discount and tax mode when reversing a discounted receipt', () => {
  const d = seed(),
    o = buildSale(d, { ...basket, discount: '5' }, 'u0', 'b1', 's', 'Cash', '')
  const reversal = refund({ ...d, sales: [o.sale], payments: o.payments }, o.sale, 'u0')[0].row
  expect(reversal.discount).toBe('250')
  expect(reversal.taxMode).toBe('Inclusive')
  expect(Number(reversal.amount)).toBe(-4750)
})
it('requires a positive whole purchase quantity and a valid GST rate', () => {
  const r = record({ price: '500', qty: '1', gst: '5', kind: 'Purchase invoice' })
  expect(() => purchase({ ...r, qty: '0.5' })).toThrow()
  expect(() => purchase({ ...r, gst: '-15' })).toThrow()
})
it('supplier return only exposes a credit for actual payments made', () => {
  const d = seed(),
    r = d.purchases[0]
  const receipt = settlement(d, r, 'u0', record({ method: 'Bank', amount: '1000' }))
  d.payments.push(receipt)
  d.stock.find((s) => s.location === r.location && s.product === r.product)!.qty = '100'
  const credit = reversePurchase(d, r)[0].row
  d.purchases.push(credit)
  expect(outstanding(d, r)).toBe(0)
  expect(outstanding(d, credit)).toBe(-1000)
})
import { grams } from '@/features/taxation/precision'
it('posts each partial delivery once and never over-receives', () => {
  const d = seed(),
    r = purchase(
      record({
        name: 'Q',
        supplier: 'sup1',
        location: 'b1',
        product: 'p0',
        price: '1000',
        gst: '5',
        kind: 'Purchase order',
        qty: '10',
        discountRate: '10',
        batch: 'B',
        expiry: '2029-01-01',
      }),
    )
  const approved = approveOrder(d, r, 'u0').row
  d.purchases.unshift(approved)
  const changes = receivePart(d, approved, '4', 'u0'),
    [order, invoice] = changes
  expect(invoice.row).toMatchObject({ amount: '3780', tax: '180', batch: 'B', expiry: '2029-01-01' })
  expect(changes[2].row.qty).toBe('28')
  d.purchases[0] = order.row
  d.purchases.push(invoice.row)
  expect(() => receivePart(d, approved, '4', 'u0')).toThrow()
  expect(() => receivePart(d, order.row, '7', 'u0')).toThrow()
  expect(receivePart(d, order.row, '6', 'u0')[0].row.status).toBe('Complete')
})
it('converts weighed units and applies a line discount to only its own line', () => {
  expect(grams('1.005')).toBe(1005)
  expect(() => grams('0.0001')).toThrow()
  const c = {
    ...basket,
    discount: '5',
    items: [
      { ...basket.items[0], lineDiscount: '10' },
      { product: 'p1', qty: 1, override: 1000 },
    ],
  }
  const d = seed()
  expect(calculate(d, c)).toMatchObject({ amount: 5200, discount: 800 })
  expect(calculate(d, { ...c, taxMode: 'Exclusive' })).toMatchObject({ amount: 5584, tax: 384 })
})
it('keeps odd negative local tax symmetric', () => {
  expect(splitTax(-945, 'Local')).toEqual({ CGST: -472, SGST: -473 })
})
it('distinguishes nonposting estimates, customer notes and no-tax normal invoices', () => {
  const d = seed()
  for (const kind of ['Quotation', 'Proforma invoice', 'Credit note', 'Debit note', 'Normal invoice']) {
    const o = buildSale(d, { ...basket, customer: 'cust0', kind }, 'u0', 'b1', '', 'Cash', '')
    if (kind === 'Normal invoice') {
      expect(o.sale.tax).toBe('0')
      expect(o.payments[0].amount).toBe('5000')
    } else {
      expect(o.payments).toHaveLength(0)
      expect(postings(d, o).map((c) => c.resource)).toEqual(['sales'])
      expect(Math.sign(+o.sale.amount)).toBe(kind === 'Credit note' ? -1 : 1)
    }
  }
})
import { total, sumsBy } from '@/types/domain'
it('prevents silent aggregate overflow and retains fractional attendance hours', () => {
  const rows = [
    record({ amount: String(Number.MAX_SAFE_INTEGER), qty: '1', hours: '2.5' }),
    record({ amount: '1', qty: String(Number.MAX_SAFE_INTEGER) }),
  ]
  expect(() => total(rows)).toThrow(/range/)
  expect(() => total(rows, 'qty')).toThrow(/range/)
  expect(() => sumsBy(rows, 'group')).toThrow(/range/)
  expect(total(rows, 'hours')).toBe(2.5)
})
it('honors wholesale pricing, customer discount and the explicit line rate together', () => {
  const d = seed()
  d.customers[1].discount = '3'
  const result = calculate(d, {
    ...emptyCart(),
    customer: 'cust1',
    discount: '2',
    items: [{ product: 'p0', qty: 1, lineDiscount: '5' }],
  })
  expect(result.lines[0].price).toBe(62550)
  expect(result.amount).toBe(56295)
})

it('checks expiry again at checkout without changing prior sales, refunds or estimates', () => {
  const d = seed()
  const product = d.products.find((row) => row.id === 'p0')!
  product.expiry = today()
  const issued = buildSale(d, basket, 'u0', 'b1', 's', 'Cash', '')
  product.expiry = '2001-01-01'
  for (const kind of ['Sales receipt', 'Normal invoice', 'GST invoice']) {
    expect(() => buildSale(d, { ...basket, kind }, 'u0', 'b1', 's', 'Cash', '')).toThrow(/expired/i)
  }
  expect(() => buildSale(d, { ...basket, kind: 'Quotation' }, 'u0', 'b1', 's', 'Cash', '')).not.toThrow()
  expect(postings(d, issued).some((change) => change.resource === 'stock')).toBe(true)
  expect(
    refund({ ...d, sales: [issued.sale], payments: issued.payments }, issued.sale, 'u0')[0].row.kind,
  ).toBe('Refund')
})
