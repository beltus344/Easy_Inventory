import { valuation } from '../inventory/valuation'
import type { Data } from '@/types/domain'
export function alerts(d: Data, site: string) {
  if (d.settings[0]?.alerts === 'Off') return []
  return valuation(d, site)
    .filter((r) => r.status === 'Low' || r.status === 'Out of stock')
    .sort((a, b) => Number(a.qty) - Number(b.qty))
}
