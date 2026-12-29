import { useState } from 'react'
import { change, locations } from '@/types/domain'
import { useData, useSave } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import { can } from '@/constants/access'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { download } from '@/utils/files'
import { money } from '@/utils/format'
import { message } from '@/api/interceptors'
import { move } from '../inventory/stock'
import { header, previewCsv } from './importCsv'
export function Import({ close }: { close: () => void }) {
  const d = useData(),
    save = useSave(),
    user = useUser()
  const [text, set] = useState(header + '\n'),
    [preview, show] = useState<ReturnType<typeof previewCsv>>(),
    [site, choose] = useState(''),
    [error, fail] = useState(''),
    [busy, lock] = useState(false)
  const stock = preview?.some((r) => r.qty)
  const valid =
    preview && !preview.some((r) => r.error) && (!stock || (!!site && can(user, 'write:inventory')))
  function update(v: string) {
    set(v)
    show(undefined)
    fail('')
  }
  return (
    <Dialog wide title="Import products" onClose={close}>
      <div className="stack">
        <p>
          CSV · INR prices, GST percentages and optional opening units. Up to 500 rows per import. Use
          one line per product.
        </p>
        <div className="row wrap">
          <Button variant="outline" onClick={() => download('product-template.csv', header + '\r\n')}>
            Download template
          </Button>
          <input
            aria-label="CSV file"
            type="file"
            accept=".csv"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              update('')
              lock(true)
              try {
                if (f.size > 1000000) throw Error('CSV exceeds 1 MB.')
                update(await f.text())
              } catch (ex) {
                fail(message(ex))
              } finally {
                lock(false)
              }
            }}
          />
        </div>
        <textarea aria-label="CSV rows" rows={5} value={text} onChange={(e) => update(e.target.value)} />
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => {
            try {
              show(previewCsv(text, d.products))
              fail('')
            } catch (ex) {
              fail(message(ex))
            }
          }}
        >
          Preview rows
        </Button>
        {preview && (
          <>
            <p>
              {preview.length} rows · {preview.filter((r) => r.error).length} errors. Correct all errors
              before import.
            </p>
            {stock &&
              (can(user, 'write:inventory') ? (
                <label>
                  Opening stock location
                  <select value={site} onChange={(e) => choose(e.target.value)}>
                    <option value="">Choose location</option>
                    {locations(d).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p role="alert">Inventory write access required to import quantities.</p>
              ))}
            <div className="stack max-h-64 overflow-auto">
              {preview.map((r) => (
                <div key={r.line} className={r.error ? 'error' : ''}>
                  Row {r.line} ·{' '}
                  {r.row
                    ? r.row.sku +
                      ' · ' +
                      r.row.name +
                      ' · ' +
                      money(+r.row.price) +
                      ' · ' +
                      r.qty +
                      ' units'
                    : r.error}
                </div>
              ))}
            </div>
            <Button
              disabled={!valid || busy}
              onClick={async () => {
                lock(true)
                try {
                  const changes = preview.flatMap(({ row, qty }) => {
                    if (!row) throw Error('Fix invalid rows first.')
                    return [
                      change('products', row),
                      ...(qty ? move(d, site, row.id, qty, 'Opening stock') : []),
                    ]
                  })
                  if (await save('Products imported', ...changes)) close()
                } catch (ex) {
                  fail(message(ex))
                } finally {
                  lock(false)
                }
              }}
            >
              Confirm import
            </Button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}
