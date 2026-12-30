import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { stockPage, quantityInput, quantityText as qty, type Site } from '@/api/stock'
import { financePage, resources } from '@/api/finance'
import { message } from '@/api/interceptors'
import { Button } from '@/components/ui/button'
import { useUser } from '@/stores/session'
import type { Row } from '@/types/domain'

export const identity = (r: Row) =>
  [
    r.code,
    r.name,
    r.condition,
    r.batch && 'Batch ' + r.batch,
    r.serial && 'Serial ' + r.serial,
    r.expiry && 'Expires ' + r.expiry,
  ]
    .filter(Boolean)
    .join(' · ')

export function stockEntry(r: Row, form: FormData, count: boolean) {
  const read = (field: string) => String(form.get(r.id + field) ?? '').trim()
  const values = { expectedVersion: Number(r.version), quantity: quantityInput(read('quantity')) }
  if (!count) return { ...values, source: r.id, unit: read('unit') || undefined }
  return {
    ...values,
    sku: r.sku,
    condition: r.condition,
    batch: r.batch || undefined,
    serial: r.serial || undefined,
    expiry: r.expiry || undefined,
    note: read('note'),
  }
}
export function StockLines({
  rows,
  change,
  site,
  count,
  newLines,
}: {
  rows: Row[]
  change: (next: Row[]) => void
  site: Site
  count: boolean
  newLines: number
}) {
  const user = useUser()
  const [search, find] = useState('')
  const [page, go] = useState(1)
  const results = useQuery({
    queryKey: ['stock', user.id, site.id, 'picker', count, page, search],
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }) =>
      stockPage(
        'Balances',
        { site: site.id, page, page_size: 50, search, ...(count ? {} : { eligible: 'true' }) },
        signal,
      ),
  })
  const options = results.data?.items.filter(
    ({ row }) =>
      !['transit', 'written_off'].includes(row.condition) && !rows.some((r) => r.id === row.id),
  )
  return (
    <>
      {rows.map((r, index) => (
        <fieldset key={r.id} className="panel stack">
          <legend>{identity(r)}</legend>
          <p>
            {count ? 'Expected' : 'Available'} {qty(r.quantity)} {r.unit}
          </p>
          <div className="fields">
            <label>
              {count ? 'Counted quantity' : 'Quantity'}
              <input name={r.id + 'quantity'} required inputMode="decimal" placeholder="0" />
            </label>
            {count ? (
              <label>
                Count note
                <input name={r.id + 'note'} maxLength={240} />
              </label>
            ) : (
              <label>
                Unit code (optional)
                <input name={r.id + 'unit'} maxLength={24} placeholder={r.unit} />
              </label>
            )}
          </div>
          {(index > 0 || newLines > 0) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => change(rows.filter((v) => v.id !== r.id))}
            >
              Remove line
            </Button>
          )}
        </fieldset>
      ))}
      <div className="fields">
        <label>
          Find stock
          <input
            type="search"
            value={search}
            placeholder="SKU, batch or serial"
            onChange={(e) => {
              find(e.target.value)
              go(1)
            }}
          />
        </label>
        <label>
          Add stock line
          <select
            value=""
            disabled={!options?.length || rows.length >= 100 - newLines}
            onChange={(e) => {
              const selected = options?.find((i) => i.row.id === e.target.value)
              if (selected) change([...rows, selected.row])
            }}
          >
            <option value="">
              {results.isPending
                ? 'Loading…'
                : options?.length
                  ? 'Choose stock…'
                  : 'No further matches on this page'}
            </option>
            {options?.map(({ row }) => (
              <option key={row.id} value={row.id}>
                {identity(row)} · {qty(row.quantity)} {row.unit}
              </option>
            ))}
          </select>
        </label>
      </div>
      {results.isError && <p role="alert">{message(results.error)}</p>}
      {(page > 1 || results.data?.next) && (
        <div className="row">
          <Button type="button" variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
            Previous stock
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!results.data?.next}
            onClick={() => go(page + 1)}
          >
            More stock
          </Button>
        </div>
      )}
    </>
  )
}

export function InvoicePicker({ site, supplier }: { site: Site; supplier: string }) {
  const user = useUser()
  const drafts = useQuery({
    queryKey: ['stock', user.id, 'drafts', site.branch, supplier],
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const rows: Row[] = []
      for (let page = 1; ; page++) {
        const result = await financePage(
          resources['Document drafts'],
          { branch: site.branch, kind: 'invoice', page, page_size: 100 },
          signal,
        )
        rows.push(...result.items.map((i) => i.row).filter((r) => r.supplier === supplier))
        if (!result.next) return rows
      }
    },
  })
  return (
    <>
      <p>
        Compare this complete delivery with one invoice draft. No supplier balance or accounting entry
        will be created.
      </p>
      {drafts.isError ? (
        <p role="alert">{message(drafts.error)}</p>
      ) : !drafts.data ? (
        <p role="status">Loading invoices…</p>
      ) : !drafts.data.length ? (
        <p role="alert">
          Create a supplier invoice draft in Billing for this branch and supplier first.
        </p>
      ) : null}
      <label>
        Supplier invoice draft
        <select required name="draft" defaultValue="">
          <option value="">Choose an invoice…</option>
          {drafts.data?.map((r) => (
            <option key={r.id} value={r.id + '/' + r.version}>
              {r.reference} · version {r.version}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
