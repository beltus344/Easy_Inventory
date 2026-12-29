import { it, expect } from 'vitest'
import { paise, today, money } from '@/utils/format'
import { config } from '@/config/env'
it('validates configuration', () => expect(config.safeParse({}).success).toBe(false))
it('uses integer paise and Indian dates', () => {
  expect(paise('123.45')).toBe(12345)
  expect(money(12345)).toBe('₹123.45')
  expect(() => paise('1.001')).toThrow()
  expect(today(new Date('2026-01-31T22:00Z'))).toBe('2026-02-01')
})
