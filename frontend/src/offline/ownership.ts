import type { Data, Row, Change } from '@/types/domain'
import type { QueueItem } from './types'
import { terminalId } from './identity'
import { postsStock } from '@/features/sales/transactions'
import type { Line } from '@/features/taxation/calculation'
export const installationId = (d: Data) => d.settings[0]?.installation || d.settings[0]?.id || 'business'
export function ownership(d: Data, s: Row) {
  const warehouse = d.warehouses.find((w) => w.id === s.location)
  return {
    installation: installationId(d),
    terminal: s.terminal || terminalId(),
    operator: s.operator,
    location: s.location,
    branch: warehouse?.branch || s.location,
    warehouse: warehouse?.id || '',
    shift: s.shift || '',
  }
}
export function localItems(items: QueueItem[], installation: string) {
  return items.filter(
    (p) =>
      (p.installation || 'business') === installation && (!p.terminal || p.terminal === terminalId()),
  )
}
export function blockReason(items: QueueItem[], changes: Change[], operator: string) {
  for (const p of items) {
    const overlap = changes.some(({ resource, row }) => {
      if (resource === 'shifts') return row.status === 'Closed' && row.id === p.sale.shift
      if (resource === 'payments') return row.document === p.id
      if (resource === 'sales') return row.original === p.id
      if (!postsStock(p.sale)) return false
      if (resource === 'stock' && row.location !== p.sale.location) return false
      if (resource !== 'stock' && !(resource === 'products' && row.status === 'Archived')) return false
      return (JSON.parse(p.sale.lines) as Line[]).some(
        (l) => l.product === (resource === 'stock' ? row.product : row.id),
      )
    })
    if (overlap)
      return p.operator === operator
        ? 'A pending transaction affects this change. Open Synchronization and retry it first.'
        : 'Another operator has a pending transaction for this stock or shift. Ask the owner to synchronize or contact an administrator.'
  }
  return ''
}
