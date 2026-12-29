import { it, expect } from 'vitest'
import { simulators } from '@/hardware/simulators/devices'
import { books } from '@/features/accounting/ledger'
import { seed } from '@/mocks/fixtures/workspace'
it('labels every hardware simulator', () => {
  for (const run of Object.values(simulators)) expect(run().mode).toBe('Simulation')
})
it('filters reports by site and date', () => {
  const d = seed(),
    date = d.sales[0].date,
    b = books(d, 'b1', date, date)
  expect(b.ledger.length).toBeGreaterThan(0)
  expect(b.ledger.every((r) => r.date === date && r.location === 'b1')).toBe(true)
})
