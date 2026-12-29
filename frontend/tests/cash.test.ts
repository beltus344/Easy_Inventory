import { it, expect } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { record } from '@/types/domain'
import { buildSale, refund } from '@/features/sales/transactions'
import { emptyCart } from '@/features/taxation/calculation'
import { cashEvent, drawer, reconcile, settlement } from '@/features/payments/cash'
const d = seed(),
  s = record({ ...drawer('u6', 'b1', 'shift'), opening: '10000', status: 'Open' }, 'shift')
d.shifts = [s]
const sale = (method = 'Cash') =>
  buildSale(
    d,
    { ...emptyCart(), customer: 'cust0', items: [{ product: 'p0', qty: 1 }] },
    'u6',
    'b1',
    s.id,
    method,
    '100',
  )
it('reconciles direct cash and counted variance in paise', () => {
  const r = sale()
  expect(reconcile(s, r.payments, '79500')).toMatchObject({
    expected: 79500,
    variance: 0,
    result: 'Balanced',
  })
  expect(reconcile(s, r.payments, '79499').result).toBe('Shortage')
  expect(reconcile(s, r.payments, '79501').result).toBe('Excess')
})
it('collects on-account invoices into the collecting drawer once', () => {
  const bill = sale('On account').sale,
    p = settlement(d, bill, 'u6', record({ amount: '69500', method: 'Cash' }))
  expect(reconcile(s, [p, p]).expected).toBe(79500)
  expect(() => settlement({ ...d, payments: [p] }, bill, 'u6', p)).toThrow(/already/)
})
it('excludes electronic tenders and includes split cash only', () => {
  expect(
    reconcile(s, [
      ...sale('Card').payments,
      ...sale('UPI').payments,
      ...sale('Split · Cash + UPI').payments,
    ]).expected,
  ).toBe(20000)
})
it('posts full cash refund to current drawer', () => {
  const r = sale(),
    rows = refund({ ...d, sales: [r.sale], payments: r.payments }, r.sale, 'u6')
  expect(
    reconcile(s, [...r.payments, ...rows.filter((c) => c.resource === 'payments').map((c) => c.row)])
      .expected,
  ).toBe(10000)
})
it('isolates multiple shifts, operators, sites, terminals and currencies', () => {
  const p = sale().payments[0]
  for (const key of ['terminal', 'location', 'operator', 'currency', 'shift'])
    expect(reconcile(s, [{ ...p, [key]: 'other' }]).expected).toBe(10000)
})
it('tracks deposits, withdrawals and adjustments with unique IDs and reasons', () => {
  const add = (r: typeof s, kind: string) =>
    cashEvent(r, record({ kind, amount: '200', reason: 'Count' }))
  const a = add(s, 'Withdrawal')
  expect(reconcile(a, []).expected).toBe(9800)
  expect(reconcile(add(add(add(a, 'Deposit'), 'Adjustment in'), 'Adjustment out'), []).expected).toBe(
    10000,
  )
  expect(() => cashEvent(a, JSON.parse(a.events)[0])).toThrow(/already/)
})
