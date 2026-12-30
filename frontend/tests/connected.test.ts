import { expect, it } from 'vitest'
import { asPaise, rupees } from '@/api/finance'
import { sessionUser } from '@/api/contracts'
import { masterFields, payload } from '@/features/products/masterFields'
import { record } from '@/types/domain'

it('keeps connected action grants and requires server navigation permissions', () => {
  const identity = {
    id: 'test',
    email: 'user@example.invalid',
    role: 'Manager',
    name: 'User',
    actions: ['catalog_write'],
  }
  expect(() => sessionUser(identity, true)).toThrow()
  expect(sessionUser({ ...identity, permissions: ['products'] }, true).actions).toEqual([
    'catalog_write',
  ])
})

it('sends exact barcode strings and omits price and stock fields on restricted edits', () => {
  const fields = masterFields('Products', {}, false, false)
  const draft = record({
    name: 'Grain',
    sku: 'A',
    barcode: '00123',
    otherCodes: '0008, abc',
    price: '300',
    cost: '120',
    qty: '900',
    min: '0.125',
    packSize: '0.250',
  })
  const body = payload('Products', draft, fields)
  expect(body.barcodes).toEqual(['00123', '0008', 'abc'])
  expect(body.min).toBe('0.125')
  expect(body.packSize).toBe('0.250')
  for (const key of ['price', 'cost', 'qty', 'id', 'date', 'gst']) expect(body).not.toHaveProperty(key)
})

it('distinguishes absent preferences from zero values', () => {
  const row = record({ name: 'Example', terms_days: '0', discount: '0', pricing: 'Retail' })
  const supplier = payload('Suppliers', row, masterFields('Suppliers', {}, false, false))
  expect(supplier.terms_days).toBe('0')
  expect(supplier).not.toHaveProperty('pricing')
  expect(payload('Customers', row, masterFields('Customers', {}, false, false))).not.toHaveProperty(
    'discount',
  )
})

it('preserves exact draft prices through the largest supported paise value', () => {
  for (const [amount, paise] of [
    ['0.01', '1'],
    ['0.29', '29'],
    ['5.10', '510'],
    ['90071992547409.91', '9007199254740991'],
  ]) {
    expect(asPaise(amount)).toBe(paise)
    expect(rupees(paise)).toBe(amount)
  }
  expect(rupees('175.00000000')).toBe('1.75')
})
it('rejects fractional paise, exponents and unsupported draft totals', () => {
  for (const amount of ['0.001', '-5', '+1', '1e2', '90071992547409.92', ''])
    expect(() => asPaise(amount)).toThrow()
  expect(() => rupees('1.05')).toThrow()
})
