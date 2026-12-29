import { it, expect } from 'vitest'
import { scanProduct, sellingSite } from '@/features/pos/scanner'
import { seed } from '@/mocks/fixtures/workspace'
const d = seed()
it.each(['8901234567', 'unknown', '', 'Basmati Rice 5 kg', 'SKU-1001'])(
  'rejects a nonexact scan %s',
  (s) => expect(() => scanProduct(d.products, s)).toThrow(/exact/),
)
it('preserves leading zeroes and selects the exact variant even across repeated scans', () => {
  const p = { ...d.products[0], parent: 'p3', variant: 'M', barcode: '000123' }
  for (let i = 0; i < 20; i++) expect(scanProduct([p], '000123')).toBe(p)
  expect(() => scanProduct([p], '123')).toThrow()
  expect(() => scanProduct([p, { ...p, id: 'other' }], '000123')).toThrow(/Duplicate/)
  expect(() => scanProduct([{ ...p, status: 'Archived' }], '000123')).toThrow()
})
it('rejects missing locations or orphan warehouses', () => {
  expect(sellingSite(d, 'b1')?.id).toBe('b1')
  expect(sellingSite(d, 'w1')?.id).toBe('w1')
  expect(sellingSite({ ...d, branches: [] }, 'w1')).toBeUndefined()
  expect(sellingSite(d, 'unknown')).toBeUndefined()
})
