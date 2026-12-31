import { expect, it } from 'vitest'
import { quantityInput, quantityText } from '@/api/stock'
import { readCheckout } from '@/api/register'
import { asPaise, rupees } from '@/api/finance'
import { stockEntry } from '@/features/inventory/StockLines'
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

it('keeps six-place stock quantities exact across entry and display', () => {
  for (const [entered, reported] of [
    ['99999999999999.999999', '99999999999999.999999'],
    ['0.000001', '0.000001'],
    ['0.120000', '0.12'],
    ['1000.000000', '1000'],
  ]) {
    expect(quantityInput(entered)).toBe(entered)
    expect(quantityText(entered)).toBe(reported)
  }
  expect(quantityText('-1.250000')).toBe('-1.25')
  for (const value of ['1e3', '1.0000001', '-1', '1,100', '100000000000000', 'NaN', ''])
    expect(() => quantityInput(value)).toThrow()
})

it('captures each counted identity with its exact snapshot and note', () => {
  const line = record(
    {
      version: '7',
      sku: 'variant',
      condition: 'quarantined',
      batch: '0007',
      serial: '0001',
      expiry: '2027-04-02',
    },
    'stock',
  )
  const form = new FormData()
  form.set('stockquantity', '0')
  form.set('stocknote', '  Shelf A  ')
  expect(stockEntry(line, form, true)).toEqual({
    sku: 'variant',
    expectedVersion: 7,
    condition: 'quarantined',
    quantity: '0',
    note: 'Shelf A',
    batch: '0007',
    serial: '0001',
    expiry: '2027-04-02',
  })
})
it('isolates transfer quantities and conversion units by source balance', () => {
  const form = new FormData()
  form.set('aquantity', '111.000001')
  form.set('aunit', 'g')
  form.set('bquantity', '5')
  const first = record({ version: '2' }, 'a')
  const next = record({ version: '3' }, 'b')
  expect(stockEntry(first, form, false)).toEqual({
    source: 'a',
    quantity: '111.000001',
    unit: 'g',
    expectedVersion: 2,
  })
  expect(stockEntry(next, form, false)).toEqual({ source: 'b', quantity: '5', expectedVersion: 3 })
  form.set('bquantity', '12.0000001')
  expect(() => stockEntry(next, form, false)).toThrow()
})

it('requires a saved checkout acknowledgment for the exact command and cart', () => {
  const cartId = crypto.randomUUID(),
    checkoutId = crypto.randomUUID()
  const expected = { cartId, checkoutId }
  const status = {
    id: checkoutId,
    operation: 'pos.checkout',
    state: 'saved',
    result: { commandId: checkoutId, resourceId: cartId, status: 'saved' },
  }
  expect(readCheckout(status, expected).state).toBe('saved')
  for (const change of [
    { id: crypto.randomUUID() },
    { operation: 'pos.prepare' },
    { state: 'conflict' },
    { result: { ...status.result, commandId: crypto.randomUUID() } },
    { result: { ...status.result, resourceId: crypto.randomUUID() } },
    { result: { ...status.result, status: 'pending' } },
  ])
    expect(() => readCheckout({ ...status, ...change }, expected)).toThrow()
})

it('accepts only an identified conflict without a saved receipt', () => {
  const cartId = crypto.randomUUID(),
    checkoutId = crypto.randomUUID()
  const expected = { cartId, checkoutId }
  const status = {
    id: checkoutId,
    operation: 'pos.checkout',
    state: 'conflict',
    result: { commandId: checkoutId, detail: 'Stale price' },
  }
  expect(readCheckout(status, expected)).toEqual({ state: 'conflict', detail: 'Stale price' })
  expect(() =>
    readCheckout({ ...status, result: { ...status.result, resourceId: cartId } }, expected),
  ).toThrow()
})
