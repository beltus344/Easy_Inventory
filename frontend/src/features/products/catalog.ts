import type { Row } from '@/types/domain'

export function codes(p: Row) {
  return [p.barcode, ...(p.otherCodes || '').split(',')].map((v) => v?.trim()).filter(Boolean)
}
export function catalogEntry(products: Row[], r: Row) {
  const sku = r.sku?.trim()
  if (!sku || products.some((p) => p.id !== r.id && p.sku.trim().toUpperCase() === sku.toUpperCase()))
    throw Error('Use a unique SKU.')
  const identifiers = codes(r)
  if (
    new Set(identifiers).size !== identifiers.length ||
    identifiers.some((c) => !/^[\x20-\x7e]{1,64}$/.test(c)) ||
    products.some((p) => p.id !== r.id && codes(p).some((c) => identifiers.includes(c)))
  )
    throw Error('Duplicate or invalid barcode. Use printable text up to 64 characters.')
  if (r.reorder && (!Number.isSafeInteger(+r.reorder) || +r.reorder < Number(r.min || 0)))
    throw Error('Set the reorder level at or above minimum stock.')
  if (r.mrp && +r.price > +r.mrp) throw Error('Selling price exceeds MRP.')
  if (r.packSize && (!Number.isSafeInteger(+r.packSize) || +r.packSize < 1))
    throw Error('Enter a whole pack size.')
  const previous = products.find((p) => p.id === r.id)
  if (r.serial && products.some((p) => p.id !== r.id && p.serial === r.serial))
    throw Error('Serial already assigned.')
  const history = previous?.priceHistory || '[]'
  const changed =
    previous && ['cost', 'price', 'wholesale', 'mrp'].some((k) => (previous[k] || '') !== (r[k] || ''))
  const priceHistory = changed
    ? JSON.stringify([
        {
          at: new Date().toISOString(),
          price: previous.price,
          cost: previous.cost,
          wholesale: previous.wholesale,
          mrp: previous.mrp,
        },
        ...JSON.parse(history),
      ])
    : history
  return { ...r, sku, priceHistory, status: r.status || 'Active' }
}
