import { expect, it } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { buildSale } from '@/features/sales/transactions'
import { readSnapshot } from '@/features/billing/snapshot'
import { emptyCart } from '@/features/taxation/calculation'
it('reprints frozen issue identity, items, taxes and tenders', () => {
  const d = seed()
  d.settings[0].legalName = 'Legal store'
  const { sale, payments } = buildSale(
    d,
    { ...emptyCart(), customer: 'cust0', items: [{ product: 'p0', qty: 1 }] },
    'u6',
    'b1',
    '',
    'Cash',
    '',
  )
  const original = readSnapshot(sale)
  d.settings[0].name = d.customers[0].name = d.branches[0].name = d.products[0].name = 'Changed'
  d.settings[0].taxMode = 'Exclusive'
  d.products[0].price = payments[0].amount = '300'
  expect(readSnapshot(sale)).toEqual(original)
  expect(original).toMatchObject({
    business: { name: 'Green Mart', legalName: 'Legal store' },
    site: { name: 'Indiranagar' },
    customer: { name: 'Ananya Rao' },
    payments: [{ amount: '69500' }],
  })
  expect(JSON.parse(sale.lines)[0]).toMatchObject({ sku: 'SKU-1001', price: 69500, tax: 3310 })
  expect(sale.name).toContain('PROVISIONAL')
  expect(readSnapshot(d.sales[0])).toBeUndefined()
})
