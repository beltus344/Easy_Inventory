import { it, expect } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { record } from '@/types/domain'
import { approve, move } from '@/features/inventory/stock'
import { parseProducts } from '@/features/products/Products'
it('balances both sides of transfer and prevents overdraw', () => {
  const d = seed()
  const c = approve(d, record({ status: 'Pending', location: 'b1', to: 'w1', product: 'p0', qty: '4' }))
  expect(c[0].row.qty).toBe('20')
  expect(c[2].row.qty).toBe('28')
  expect(() => move(d, 'b1', 'p0', -25, 'Damaged')).toThrow()
})
it('parses and validates product rows', () => {
  expect(parseProducts('header\nRice,R1,45.50,25,5')[0].price).toBe('4550')
  expect(() => parseProducts('header\nRice,,1,2,3')).toThrow()
})
