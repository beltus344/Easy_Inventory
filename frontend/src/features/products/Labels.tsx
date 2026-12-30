import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { Row } from '@/types/domain'
import { useData } from '@/hooks/useData'
import { money } from '@/utils/format'
import { printDocument } from '@/hardware/printer'
import { codes } from './catalog'
import { code39 } from './code39'
import '../billing/print.css'
import './labels.css'

type Entry = { id: string; code: string; count: number }
export function Labels() {
  return <CatalogLabels items={useData().products} />
}
export function CatalogLabels({ items }: { items: Row[] }) {
  const [show, open] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => open(true)}>
        Barcode labels
      </Button>
      {show && <Sheet items={items} close={() => open(false)} />}
    </>
  )
}
function Sheet({ close, items }: { close: () => void; items: Row[] }) {
  const products = items.filter((p) => p.status === 'Active' && codes(p).length)
  const [id, choose] = useState(products[0]?.id || ''),
    [code, select] = useState(''),
    [count, quantity] = useState(1)
  const [width, setWidth] = useState(70),
    [height, setHeight] = useState(40),
    [entries, set] = useState<Entry[]>([]),
    [error, fail] = useState('')
  const product = products.find((p) => p.id === id)
  const options = product ? codes(product) : []
  const dimensions = width >= 35 && width <= 180 && height >= 35 && height <= 120
  const rows = entries.flatMap((e) => {
    const item = products.find((p) => p.id === e.id)
    if (!item || !codes(item).includes(e.code)) return []
    return Array.from({ length: e.count }, () => ({ ...e, item, symbol: code39(e.code) }))
  })
  const valid =
    dimensions &&
    rows.length === entries.reduce((s, r) => s + r.count, 0) &&
    rows.every((r) => (width - 5) / r.symbol.width >= 0.19)
  return (
    <Dialog title="Barcode labels" wide onClose={close}>
      <div className="stack no-print">
        <p>
          Internal Code 39 · Uses existing identifiers. Print on A4 at actual size and verify with your
          scanner.
        </p>
        <div className="fields">
          <label>
            Label product
            <select
              value={id}
              onChange={(e) => {
                choose(e.target.value)
                select('')
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.sku}
                </option>
              ))}
            </select>
          </label>
          <label>
            Existing barcode
            <select value={code || options[0]} onChange={(e) => select(e.target.value)}>
              {options.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Label quantity
            <input
              type="number"
              min={1}
              max={100}
              value={count || ''}
              onChange={(e) => quantity(+e.target.value)}
            />
          </label>
          <label>
            Width (mm)
            <input
              type="number"
              min={35}
              max={180}
              value={width || ''}
              onChange={(e) => setWidth(+e.target.value)}
            />
          </label>
          <label>
            Height (mm)
            <input
              type="number"
              min={35}
              max={120}
              value={height || ''}
              onChange={(e) => setHeight(+e.target.value)}
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        {!valid && (
          <p role="alert">
            Use 35–180 mm width and 35–120 mm height. Widen dense codes or clear stale selections.
          </p>
        )}
        <div className="row wrap">
          <Button
            disabled={!product}
            variant="outline"
            onClick={() => {
              try {
                const value = code || options[0]
                code39(value)
                if (!Number.isInteger(count) || count < 1 || count + rows.length > 100)
                  throw Error('Select 1 to 100 labels per sheet run.')
                set([...entries, { id, count, code: value }])
                fail('')
              } catch (e) {
                fail(e instanceof Error ? e.message : 'Invalid barcode.')
              }
            }}
          >
            Add labels
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              set([])
              fail('')
            }}
          >
            Clear sheet
          </Button>
          <Button disabled={!valid || !rows.length} onClick={() => printDocument('A4')}>
            Print labels
          </Button>
        </div>
        <h3>Print preview · {rows.length}</h3>
      </div>
      <div className="label-sheet">
        {dimensions &&
          rows.map(({ item, code, symbol }, index) => (
            <article key={index} style={{ width: width + 'mm', height: height + 'mm' }}>
              <strong>
                {item.name} {item.variant}
              </strong>
              <div>
                {item.sku} · {item.mrp ? 'MRP ' + money(+item.mrp) + ' · ' : ''}Sell {money(+item.price)}
              </div>
              <svg
                role="img"
                aria-label={'Code 39 ' + code}
                viewBox={'0 0 ' + symbol.width + ' 40'}
                preserveAspectRatio="none"
              >
                {symbol.bars.map((b) => (
                  <rect key={b.x} {...b} height={40} />
                ))}
              </svg>
              {code}
            </article>
          ))}
      </div>
    </Dialog>
  )
}
