import { it, expect } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { record, change, units } from '@/types/domain'
import { ownership, blockReason, localItems } from '@/offline/ownership'
import { project } from '@/offline/repositories/sales'
import { buildSale } from '@/features/sales/transactions'
import { emptyCart } from '@/features/taxation/calculation'
const d = seed(),
  sale = buildSale(
    d,
    { ...emptyCart(), items: [{ product: 'p0', qty: 1 }] },
    'u0',
    'w1',
    's',
    'Cash',
    '',
  )
const p = {
  ...ownership(d, sale.sale),
  ...sale,
  id: sale.sale.id,
  status: 'pending' as const,
  attempts: 0,
  next: 0,
  error: '',
  created: Date.now(),
}
it('permits unrelated shifts and stock while blocking only affected changes', () => {
  expect(p).toMatchObject({ warehouse: 'w1', branch: 'b1', operator: 'u0', shift: 's' })
  expect(blockReason([p], [change('shifts', record({ status: 'Open' }))], 'u6')).toBe('')
  expect(blockReason([p], [change('shifts', record({ status: 'Closed' }, 's'))], 'u0')).toMatch(/retry/)
  expect(blockReason([p], [change('stock', d.stock[0])], 'u6')).toBe('')
  expect(blockReason([p], [change('stock', record({ location: 'w1', product: 'p0' }))], 'u6')).toMatch(
    /Another operator/,
  )
})
it('reserves physical stock across operators without projecting private receipts', () => {
  const view = project(d, [p], 'u6')
  expect(view.sales).toHaveLength(d.sales.length)
  expect(view.payments).toHaveLength(d.payments.length)
  expect(units(view, 'w1', 'p0')).toBe(23)
  expect(units(view, 'b1', 'p0')).toBe(24)
  expect(localItems([p], 'unrelated')).toEqual([])
})
