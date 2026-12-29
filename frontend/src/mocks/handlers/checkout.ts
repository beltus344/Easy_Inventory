import { priceFor, type Line } from '@/features/taxation/calculation'
import type { Data, Row } from '@/types/domain'
import { can, type User } from '@/constants/access'
export function checkoutConflict(d: Data, sale: Row, user: User) {
  const customer = d.customers.find((c) => c.id === sale.customer)
  if (sale.customer && !customer) return 'Customer unavailable.'
  const lines: Line[] = JSON.parse(sale.lines)
  for (const l of lines) {
    const p = d.products.find((p) => p.id === l.product)
    if (!p || p.status === 'Archived') return 'Product unavailable.'
    if ((l.override !== undefined || Number(l.lineDiscount)) && !can(user, 'override'))
      return 'Override permission required.'
    if (
      (l.override ?? priceFor(p, customer)) !== l.price ||
      (sale.kind !== 'Normal invoice' && +p.gst !== l.gst)
    )
      return 'Price or GST changed. Review the issued sale.'
  }
}
