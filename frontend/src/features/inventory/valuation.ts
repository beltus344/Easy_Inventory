import { locations, stockKey, type Data, type Row } from '@/types/domain'
export function stocked(d: Data, id: string) {
  return d.stock.some((s) => s.product === id && Number(s.qty) !== 0)
}
export const archiveWarning =
  'Stock remains at one or more sites. Sell or reconcile all units before archiving.'
export function valuation(d: Data, location = ''): Row[] {
  const balances = new Map(d.stock.map((s) => [stockKey(s.location, s.product), Number(s.qty)]))
  return locations(d)
    .filter((s) => !location || s.id === location)
    .flatMap((s) =>
      d.products.flatMap((p) => {
        const id = stockKey(s.id, p.id),
          qty = balances.get(id) ?? 0,
          amount = qty * Number(p.cost)
        const archived = p.status === 'Archived'
        if (archived && !qty) return []
        if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(qty))
          throw Error('Check cost and stock for ' + p.sku)
        return [
          {
            ...p,
            id,
            product: p.id,
            name: p.name + (archived ? ' (archived)' : ''),
            site: s.name,
            location: s.id,
            qty: String(qty),
            amount: String(amount),
            status: archived
              ? 'Archived stock'
              : !qty
                ? 'Out of stock'
                : qty <= Number(p.reorder || p.min)
                  ? 'Low'
                  : 'Available',
          },
        ]
      }),
    )
}
