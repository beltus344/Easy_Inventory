import { expect, it } from 'vitest'
import { record, blank } from '@/types/domain'
import { purchase, receive } from '@/features/purchases/logic'
it('records input tax and receives goods exactly once', () => {
  const r = purchase(
    record({ kind: 'Purchase order', location: 'x', product: 'y', qty: '3', price: '1000', gst: '5' }),
  )
  expect(r.amount).toBe('3150')
  const changes = receive(blank(), r)
  expect(changes[1].row.qty).toBe('3')
  expect(() => receive(blank(), changes[0].row)).toThrow()
})
