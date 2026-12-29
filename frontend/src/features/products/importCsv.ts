import { record, type Row } from '@/types/domain'
import { paise } from '@/utils/format'
import { catalogEntry } from './catalog'

export const header = 'Name,SKU,Price,Cost,GST,Barcode,Quantity'
function cells(line: string) {
  const parts: string[] = []
  let rest = line
  for (;;) {
    const m = rest.match(/^(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/)
    if (!m) throw Error('Invalid quotes. Keep one product per line.')
    parts.push((m[1] ?? m[2]).replaceAll('""', '"').trim())
    if (!m[3]) return parts
    rest = rest.slice(m[0].length)
  }
}
export function previewCsv(text: string, existing: Row[]) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/)
  const columns =
    lines
      .shift()
      ?.split(',')
      .map((k) => k.trim().toLowerCase())
      .join(',') || ''
  const size = columns.split(',').length
  if (size < 5 || size > 7 || columns !== header.toLowerCase().split(',').slice(0, size).join(','))
    throw Error('Use the template header. Barcode and Quantity columns may be omitted.')
  if (!lines.length || lines.length > 500) throw Error('Provide 1 to 500 product rows.')
  const catalog = [...existing]
  return lines.map((line, i) => {
    try {
      const parts = cells(line)
      if (parts.length !== size) throw Error('Column count differs from header.')
      const [name, sku, price, cost, gst, barcode = '', qty = ''] = parts
      if (!name || !sku) throw Error('Name and SKU are required.')
      if (!['0', '5', '12', '18', '28'].includes(gst)) throw Error('Unsupported GST rate.')
      if (qty && (!/^\d+$/.test(qty) || !Number.isSafeInteger(+qty)))
        throw Error('Use whole, non-negative opening units.')
      const row: Row = catalogEntry(
        catalog,
        record({
          name,
          sku,
          price: String(paise(price)),
          cost: String(paise(cost)),
          gst,
          barcode,
          unit: 'pcs',
          min: '0',
        }),
      )
      if (!Number.isSafeInteger(+row.cost * Number(qty)))
        throw Error('Stock value exceeds supported range.')
      if (+row.price < 0 || +row.cost < 0) throw Error('Prices cannot be negative.')
      catalog.push(row)
      return { line: i + 2, row, qty: Number(qty), error: '' }
    } catch (e) {
      return { line: i + 2, error: e instanceof Error ? e.message : 'Invalid row' }
    }
  })
}
