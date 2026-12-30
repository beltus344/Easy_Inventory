import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Table } from '@/components/tables/Table'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import { useCommand } from '@/api/masters'
import { download } from '@/utils/files'
import { money } from '@/utils/format'
import { record, type Row } from '@/types/domain'

type Preview = { row: number; sku: string; name: string; error: string }
export function CatalogImport({ close, refresh }: { close: () => void; refresh: () => Promise<void> }) {
  const [preview, setPreview] = useState<Preview[]>([])
  const [csv, setCsv] = useState('')
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const send = useCommand()
  return (
    <Dialog title="Import products" wide onClose={close}>
      <div className="stack">
        <p>
          Up to 100 new products. Prices use rupees. Use an active unit code. Stock quantities are
          excluded.
        </p>
        <Button
          variant="outline"
          onClick={() =>
            download('catalog-template.csv', 'Name,SKU,Price,Cost,GST,Barcode,Unit,MRP,Wholesale\r\n')
          }
        >
          Download template
        </Button>
        <label>
          Product CSV
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={async (e) => {
              setPreview([])
              fail('')
              setCsv('')
              const file = e.target.files?.[0]
              if (!file) return
              lock(true)
              try {
                if (file.size > 250000) throw Error('Choose a CSV under 250 KB.')
                const csv = await file.text()
                const response = await foundation.post<{ rows: Preview[] }>('products/import-preview/', {
                  csv,
                })
                setCsv(csv)
                setPreview(response.data.rows)
              } catch (e) {
                fail(message(e))
              } finally {
                lock(false)
              }
            }}
          />
        </label>
        {preview.length > 0 && (
          <Table
            compact
            title="Import preview"
            rows={preview.map((p) =>
              record({ name: p.name, sku: p.sku, row: String(p.row), error: p.error || 'Ready' }),
            )}
            cols={[
              ['row', 'Row'],
              ['name', 'Product'],
              ['sku', 'SKU'],
              ['error', 'Validation'],
            ]}
          />
        )}
        {error && <p role="alert">{error}</p>}
        <Button
          disabled={busy || !preview.length || preview.some((p) => p.error)}
          onClick={async () => {
            lock(true)
            try {
              await send('products/import', { csv })
              await refresh()
              toast.success('Products imported')
              close()
            } catch (e) {
              fail(message(e))
            } finally {
              lock(false)
            }
          }}
        >
          Confirm import
        </Button>
      </div>
    </Dialog>
  )
}

export async function exportProducts() {
  try {
    const response = await foundation.get<string>('products/export/', {
      responseType: 'text',
      headers: { Accept: '*/*' },
    })
    if (!String(response.headers['content-type']).startsWith('text/csv'))
      throw Error('Export unavailable. Narrow the catalog before exporting.')
    download('catalog.csv', response.data)
  } catch (e) {
    toast.error(message(e))
  }
}

type Price = {
  id: string
  list: string
  amount: string
  starts: string
  ends: string | null
  reason: string
}
export function History({ item, close }: { item: Row; close: () => void }) {
  const [page, go] = useState(1)
  const history = useQuery({
    queryKey: ['prices', item.id, page],
    queryFn: async () =>
      (
        await foundation.get<{ results: Price[]; next: string | null }>('catalog/prices/', {
          params: { sku: item.id, page, page_size: 20 },
        })
      ).data,
  })
  return (
    <Dialog title={'Price history · ' + item.sku} wide onClose={close}>
      {history.isError ? (
        <p role="alert">{message(history.error)}</p>
      ) : !history.data ? (
        <p>Loading prices…</p>
      ) : (
        <>
          <Table
            compact
            title="Price versions"
            size={20}
            rows={history.data.results.map((p) =>
              record(
                {
                  name: p.list,
                  amount: money(Number(p.amount)),
                  starts: new Date(p.starts).toLocaleString(),
                  ends: p.ends ? new Date(p.ends).toLocaleString() : 'Current',
                  reason: p.reason,
                },
                p.id,
              ),
            )}
            cols={[
              ['name', 'List'],
              ['amount', 'Price'],
              ['starts', 'From'],
              ['ends', 'To'],
              ['reason', 'Reason'],
            ]}
          />
          <div className="row">
            <Button disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </Button>
            <Button disabled={!history.data.next} onClick={() => go(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
    </Dialog>
  )
}
