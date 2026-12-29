import { it, expect } from 'vitest'
import { books } from '@/features/accounting/ledger'
import { punch } from '@/features/attendance/time'
import { seed } from '@/mocks/fixtures/workspace'
import { total } from '@/types/domain'
it('balances journal entries and balance sheet', () => {
  const b = books(seed(), '')
  expect(total(b.balances, 'debit')).toBe(total(b.balances, 'credit'))
  expect(b.assets).toBe(b.liabilities + b.equity)
})
it('calculates hours and flags in IST', () => {
  const e = seed().employees[0],
    r = punch(e, 'b1', 'Manual', [], new Date('2026-01-01T04:30Z'))
  expect(punch(e, 'b1', 'Manual', [r], new Date('2026-01-01T11:30Z'))).toMatchObject({
    hours: '7.00',
    status: 'Late · Early departure',
  })
})
