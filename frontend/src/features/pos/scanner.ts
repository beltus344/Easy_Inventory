import { codes } from '../products/catalog'
import { locations, type Data, type Row } from '@/types/domain'
export function scanProduct(products: Row[], raw: string): Row {
  const value = raw.trim()
  const exact = products.filter((p) => p.status === 'Active' && codes(p).includes(value))
  if (exact.length > 1)
    throw Error('Duplicate barcode. Select the correct SKU manually and correct the catalog.')
  if (!value || !exact.length) throw Error('No exact barcode. Check the scan or select a product below.')
  return exact[0]
}
export function sellingSite(d: Data, id: string) {
  const matches = locations(d).filter((s) => s.id === id)
  if (matches.length !== 1) return undefined
  const warehouse = d.warehouses.find((w) => w.id === id)
  if (warehouse && !d.branches.some((b) => b.id === warehouse.branch)) return undefined
  return matches[0]
}
