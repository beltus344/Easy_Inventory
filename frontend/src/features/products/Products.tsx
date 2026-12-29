import { stocked, archiveWarning } from '../inventory/valuation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Directory } from '@/components/shared/Directory'
import { Confirm, Tabs } from '@/components/shared/Common'
import { field, nameField, pick, type Field } from '@/components/forms/Editor'
import { amount, Table } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useData, useSave } from '@/hooks/useData'
import { useSession } from '@/stores/session'
import { type Row, record, units, locations, change } from '@/types/domain'
import { paise } from '@/utils/format'
import { message } from '@/api/interceptors'
export function parseProducts(text: string) {
  const entries = text.trim().split(/\r?\n/).slice(1)
  if (!entries.length) throw Error('Include a header and product rows.')
  return entries.map((line) => {
    const [name, sku, price, cost, gst, barcode = ''] = line.split(',').map((v) => v.trim())
    if (
      !name ||
      !sku ||
      !['0', '5', '12', '18', '28'].includes(gst) ||
      paise(price) < 0 ||
      paise(cost) < 0
    )
      throw Error('Invalid product row: ' + line)
    return record({
      name,
      sku,
      price: String(paise(price)),
      cost: String(paise(cost)),
      gst,
      barcode,
      status: 'Active',
      unit: 'pcs',
      min: '0',
    })
  })
}
function Import({ close }: { close: () => void }) {
  const [text, set] = useState('Name,SKU,Price,Cost,GST,Barcode\n'),
    save = useSave()
  return (
    <Dialog title="Import products" onClose={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            const rows = parseProducts(text)
            if (await save('Products imported', ...rows.map((r) => change('products', r)))) close()
          } catch (e) {
            toast.error(message(e))
          }
        }}
      >
        <p>
          Simple CSV with header. Use rupees and avoid embedded commas. GST rates 0, 5, 12, 18 or 28.
        </p>
        <input
          type="file"
          aria-label="CSV file"
          accept=".csv"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) set(await f.text())
          }}
        />
        <textarea
          aria-label="CSV rows"
          rows={7}
          required
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <Button>Import</Button>
      </form>
    </Dialog>
  )
}
export default function Products() {
  const d = useData(),
    save = useSave(),
    location = useSession((s) => s.location)
  const [tab, set] = useState('Active'),
    [show, open] = useState(false)
  const fields: Field[] = [
    nameField,
    field('sku', 'SKU'),
    field('barcode', 'Barcode', undefined, true),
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
        ['qty', 'In stock'],
        ['gst', 'GST %'],
        ['expiry', 'Expiry'],
      ]}
      rows={d.products
        .filter((p) => p.status === tab)
        .map((p) => ({ ...p, qty: String(units(d, location, p.id)) }))}
      top={<Tabs value={tab} set={set} values={['Active', 'Archived']} />}
      prepare={(r) => ({ ...r, status: r.status || 'Active' })}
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
        <Table
          title="Stock by location"
          compact
          rows={locations(d).map((l) => ({ ...l, qty: String(units(d, l.id, r.id)) }))}
          cols={[
            ['name', 'Location'],
            ['qty', 'Units'],
          ]}
        />
      )}
      extra={
        <>
          <Button variant="outline" onClick={() => open(true)}>
            Import CSV
          </Button>
          {show && <Import close={() => open(false)} />}
        </>
      }
    />
  )
}
