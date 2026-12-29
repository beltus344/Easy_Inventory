import { expect, it } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { calculate, emptyCart, splitTax } from '@/features/taxation/calculation'
import { buildSale, postings, refund } from '@/features/sales/transactions'
const d = seed(),
  cart = { ...emptyCart(), items: [{ product: 'p0', qty: 2, override: 10500 }], coupon: 'SAVE10' }
it('rounds discounts per line and splits GST without losing odd paise', () => {
  expect(calculate(d, cart)).toMatchObject({ amount: 18900, tax: 900, discount: 2100 })
  expect(calculate(d, { ...cart, taxMode: 'Exclusive' })).toMatchObject({ amount: 19845, tax: 945 })
  expect(splitTax(945, 'Local')).toEqual({ CGST: 472, SGST: 473 })
  expect(splitTax(945, 'Interstate')).toEqual({ IGST: 945 })
})
it('balances split payments, decrements stock and prevents duplicate posting', () => {
  const sale = buildSale(d, cart, 'user', 'b1', 'shift', 'Split · Cash + UPI', '50')
  expect(sale.payments.map((r) => r.amount)).toEqual(['5000', '13900'])
  expect(postings(d, sale).find((c) => c.resource === 'stock')?.row.qty).toBe('22')
  expect(() => postings({ ...d, sales: [sale.sale] }, sale)).toThrow()
  expect(
    refund({ ...d, sales: [sale.sale], payments: sale.payments }, sale.sale, 'user')[0].row.amount,
  ).toBe('-18900')
})
