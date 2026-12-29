import { expect, it } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { valuation, stocked } from '@/features/inventory/valuation'
import { move, approve } from '@/features/inventory/stock'
import { record, total, type Change } from '@/types/domain'
it('protects stocked SKUs, preserves legacy value and excludes empty archived items', () => {
  const d = seed()
  d.stock[0].qty = '21'
  expect(stocked(d, 'p0')).toBe(true)
  expect(stocked(d, 'p2')).toBe(false)
  const before = total(valuation(d))
  d.products[0].status = d.products[2].status = 'Archived'
  expect(total(valuation(d))).toBe(before)
  expect(total(valuation(d).filter((r) => r.product === 'p0'))).toBe(3356850)
  expect(valuation(d).some((r) => r.product === 'p2')).toBe(false)
})
it('reconciles site valuations after transfers, adjustments and returns', () => {
  const d = seed(),
    apply = (changes: Change[]) => {
      for (const { resource, row } of changes)
        if (resource === 'stock')
          Object.assign(
            d.stock.find((r) => r.id === row.id)!,
            row,
          )
    }
  const overall = total(valuation(d)),
    branch = total(valuation(d, 'b1'))
  apply(approve(d, record({ product: 'p0', location: 'b1', to: 'w1', qty: '3', status: 'Pending' })))
  expect(total(valuation(d))).toBe(overall)
  expect(total(valuation(d, 'b1'))).toBe(branch - 3 * 48650)
  apply(move(d, 'w1', 'p0', -2, 'Adjustment'))
  expect(total(valuation(d))).toBe(overall - 97300)
  apply(move(d, 'w1', 'p0', 2, 'Refund'))
  expect(['b1', 'b2', 'w1'].reduce((sum, id) => sum + total(valuation(d, id)), 0)).toBe(overall)
})
