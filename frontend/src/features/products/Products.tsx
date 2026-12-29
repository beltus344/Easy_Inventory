import { money } from '@/utils/format'
import { stocked, archiveWarning } from '../inventory/valuation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Directory } from '@/components/shared/Directory'
import { Confirm, Tabs } from '@/components/shared/Common'
import { field, nameField, pick, type Field } from '@/components/forms/Editor'
import { amount, Table } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { Import } from './Import'
import { Labels } from './Labels'
import { catalogEntry } from './catalog'
import { previewCsv, header } from './importCsv'
import { useData, useSave } from '@/hooks/useData'
import { useSession } from '@/stores/session'
import { type Row, stockByProduct, units, locations, change } from '@/types/domain'
// Retain the old parser's free-form heading for callers that supply five or six columns.
export function parseProducts(text: string) {
  const [, ...lines] = text.trim().split(/\r?\n/)
  const columns = lines[0]?.split(',').length
  return previewCsv([header.split(',').slice(0, columns).join(','), ...lines].join('\n'), []).map(
    ({ row, error }) => {
      if (!row) throw Error(error)
      return row
    },
  )
}
export default function Products() {
  const d = useData(),
    save = useSave(),
    location = useSession((s) => s.location)
  const [tab, set] = useState('Active'),
    [show, open] = useState(false)
  const counts = stockByProduct(d.stock, location)
  const fields: Field[] = [
    nameField,
    field('sku', 'SKU'),
    field('barcode', 'Barcode', undefined, true),
    field('otherCodes', 'Additional codes (comma separated)', undefined, true),
    field('mrp', 'MRP (₹)', 'money', true),
    field('packSize', 'Base units per pack', 'number', true),
    field('serial', 'Serial number', undefined, true),
    pick(
      'category',
      'Category',
      d.categories.filter((r) => r.kind === 'Category'),
      true,
    ),
    pick(
      'subcategory',
      'Subcategory',
      d.categories.filter((r) => r.kind === 'Subcategory'),
      true,
    ),
    field('brand', 'Brand', undefined, true),
    { ...field('unit', 'Unit'), initial: 'pcs' },
    field('cost', 'Purchase price (₹)', 'money'),
    field('price', 'Selling price (₹)', 'money'),
    field('wholesale', 'Wholesale price (₹)', 'money', true),
    { ...pick('gst', 'GST rate (%)', ['0', '5', '12', '18', '28']), initial: '5' },
    field('hsn', 'HSN/SAC', undefined, true),
    { ...field('min', 'Minimum stock', 'number'), initial: '5' },
    field('reorder', 'Reorder level', 'number', true),
    field('variant', 'Variant / size', undefined, true),
    pick('parent', 'Parent product', d.products, true),
    field('batch', 'Batch number', undefined, true),
    field('expiry', 'Expiry date', 'date', true),
    field('image', 'Product image', 'image', true),
  ]
  return (
    <Directory
      title="Products"
      singular="product"
      resource="products"
      fields={fields}
      cols={[
        [
          'name',
          'Product',
          (r) => (
            <div className="row">
              {r.image && <img width="32" alt="" src={r.image} />}
              {r.name} {r.variant}
            </div>
          ),
        ],
        ['sku', 'SKU'],
        ['barcode', 'Barcode'],
        amount('price', 'Selling price'),
        ['qty', location ? 'In stock' : 'In stock (all locations)'],
        ['gst', 'GST %'],
        ['expiry', 'Expiry'],
      ]}
      rows={d.products
        .filter((p) => p.status === tab)
        .map((p) => ({ ...p, qty: String(counts.get(p.id) || 0) }))}
      top={<Tabs value={tab} set={set} values={['Active', 'Archived']} />}
      prepare={(r) => catalogEntry(d.products, r)}
      actions={(r) =>
        tab === 'Active' && stocked(d, r.id) ? (
          <Button size="sm" variant="outline" onClick={() => toast.error(archiveWarning)}>
            Archive
          </Button>
        ) : (
          <Confirm
            label={tab === 'Active' ? 'Archive' : 'Restore'}
            description={'Change the catalog status of ' + r.name + '?'}
            run={() =>
              save(
                'Status changed',
                change('products', {
                  ...d.products.find((p) => p.id === r.id)!,
                  status: tab === 'Active' ? 'Archived' : 'Active',
                }),
              )
            }
          />
        )
      }
      details={(r: Row) => (
        <>
          {r.priceHistory && r.priceHistory !== '[]' && (
            <Table
              compact
              title="Previous prices"
              rows={JSON.parse(r.priceHistory).map((h: Row, i: number) => ({ ...h, id: String(i) }))}
              cols={[
                ['at', 'Replaced at (UTC)'],
                amount('price', 'Selling'),
                amount('cost', 'Cost'),
                ['wholesale', 'Wholesale', (h) => (h.wholesale ? money(+h.wholesale) : '—')],
                ['mrp', 'MRP', (h) => (h.mrp ? money(+h.mrp) : '—')],
              ]}
            />
          )}
          <Table
            title="Stock by location"
            compact
            rows={locations(d).map((l) => ({ ...l, qty: String(units(d, l.id, r.id)) }))}
            cols={[
              ['name', 'Location'],
              ['qty', 'Units'],
            ]}
          />
        </>
      )}
      extra={
        <>
          <Button variant="outline" onClick={() => open(true)}>
            Import CSV
          </Button>
          <Labels />
          {show && <Import close={() => open(false)} />}
        </>
      }
    />
  )
}
