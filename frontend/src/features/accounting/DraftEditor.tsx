import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { list, type DirectoryName } from '@/api/masters'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import { asPaise, kinds, rupees, type FinanceItem } from '@/api/finance'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useUser } from '@/stores/session'
import type { Row } from '@/types/domain'
import { today } from '@/utils/format'

function Lookup({
  resource,
  label,
  name,
  initial,
  required = false,
}: {
  resource: DirectoryName
  label: string
  name: string
  initial?: string
  required?: boolean
}) {
  const [search, find] = useState('')
  const [selected, choose] = useState(initial ?? '')
  const user = useUser()
  const query = useQuery({
    queryKey: ['finance-options', user.id, resource, search, selected],
    queryFn: async ({ signal }) => {
      const { rows } = await list(resource, { search, page_size: 20 }, signal)
      if (selected && !rows.some((r) => r.id === selected)) {
        const result = await foundation.get(resource.toLowerCase() + '/' + selected + '/', { signal })
        rows.unshift(result.data)
      }
      return rows
    },
  })
  return (
    <div className="stack">
      <label>
        Find {label.toLowerCase()}
        <input
          type="search"
          value={search}
          onChange={(e) => find(e.target.value)}
          placeholder="Search by name or code"
        />
      </label>
      <label>
        {label}
        <select
          name={name}
          required={required}
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{required ? 'Select…' : 'None'}</option>
          {selected && !query.data && <option value={selected}>Selected record</option>}
          {query.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.sku || r.code} · {r.name} {r.variant} {r.unit}
            </option>
          ))}
        </select>
      </label>
      {query.isError && (
        <p role="alert">
          Unable to load choices.{' '}
          <Button type="button" onClick={() => query.refetch()}>
            Retry
          </Button>
        </p>
      )}
    </div>
  )
}

type Props = {
  billing: boolean
  item?: FinanceItem
  branches: Row[]
  windows: Row[]
  accounts: Row[]
  close: () => void
  save: (data: Record<string, unknown>) => Promise<void>
}

export function DraftEditor({ billing, item, branches, windows, accounts, close, save }: Props) {
  const row = item?.row
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [lines, change] = useState(() =>
    (item?.lines ?? (billing ? [{}] : [{ side: 'debit' }, { side: 'credit' }])).map(
      (values: Record<string, unknown>) => ({ key: crypto.randomUUID(), values }),
    ),
  )
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (key: string) => String(form.get(key) ?? '').trim()
    setBusy(true)
    fail('')
    try {
      await save({
        context: { branch: row?.branch || get('branch') },
        date: get('date'),
        reference: get('reference'),
        ...(billing
          ? {
              year: get('window'),
              kind: get('kind'),
              customer: get('customer') || null,
              supplier: get('supplier') || null,
            }
          : { period: get('window'), description: get('description') }),
        lines: lines.map(({ key }) =>
          billing
            ? {
                sku: get(key + 'sku'),
                quantity: get(key + 'qty'),
                rate: asPaise(get(key + 'rate')),
                discount: asPaise(get(key + 'discount')),
              }
            : {
                account: get(key + 'account'),
                side: get(key + 'side'),
                amount: asPaise(get(key + 'amount')),
              },
        ),
      })
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      wide
      title={(item ? 'Edit ' : 'New ') + (billing ? 'document draft' : 'journal draft')}
      onClose={close}
    >
      <form className="stack" onSubmit={submit}>
        <p>
          {billing
            ? 'Enter unit prices and absolute line discounts. Taxes and payable totals are pending approval.'
            : 'Use distinct posting accounts. Debits and credits must balance. Saving a draft makes no ledger entry.'}
        </p>
        <div className="fields">
          <label>
            Branch
            <select name="branch" required defaultValue={row?.branch} disabled={!!row}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {billing ? 'Financial year' : 'Open period'}
            <select name="window" required defaultValue={row?.year || row?.period}>
              {windows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input type="date" name="date" required defaultValue={row?.date ?? today()} />
          </label>
          <label>
            Reference
            <input required name="reference" maxLength={80} defaultValue={row?.reference} />
          </label>
          {billing ? (
            <label>
              Document type
              <select required name="kind" defaultValue={row?.kind}>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {k.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Description
              <input name="description" required maxLength={500} defaultValue={row?.description} />
            </label>
          )}
        </div>
        {billing && (
          <>
            <small>Choose one contact or leave both blank.</small>
            <div className="fields">
              <Lookup name="customer" resource="Customers" label="Customer" initial={row?.customer} />
              <Lookup name="supplier" resource="Suppliers" label="Supplier" initial={row?.supplier} />
            </div>
          </>
        )}
        {lines.map(({ key, values: v }, index) => (
          <fieldset className="panel stack" key={key}>
            <legend>Line {index + 1}</legend>
            <div className="fields">
              {billing ? (
                <>
                  <Lookup
                    name={key + 'sku'}
                    resource="Products"
                    label="Product"
                    required
                    initial={String(v.sku ?? '')}
                  />
                  <label>
                    Base quantity
                    <input
                      required
                      name={key + 'qty'}
                      inputMode="decimal"
                      defaultValue={String(v.quantity ?? '1')}
                    />
                  </label>
                  <label>
                    Unit price (₹)
                    <input
                      required
                      name={key + 'rate'}
                      inputMode="decimal"
                      defaultValue={v.rate == null ? '' : rupees(String(v.rate))}
                    />
                  </label>
                  <label>
                    Line discount (₹)
                    <input
                      required
                      name={key + 'discount'}
                      inputMode="decimal"
                      defaultValue={rupees(String(v.discount ?? 0))}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Account
                    <select required name={key + 'account'} defaultValue={String(v.account ?? '')}>
                      <option value="">Select…</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Side
                    <select name={key + 'side'} defaultValue={String(v.side ?? 'debit')}>
                      <option value="debit">Debit</option>
                      <option value="credit">Credit</option>
                    </select>
                  </label>
                  <label>
                    Amount (₹)
                    <input
                      required
                      name={key + 'amount'}
                      inputMode="decimal"
                      defaultValue={v.amount == null ? '' : rupees(String(v.amount))}
                    />
                  </label>
                </>
              )}
            </div>
            {lines.length > (billing ? 1 : 2) && (
              <Button
                variant="ghost"
                type="button"
                onClick={() => change(lines.filter((l) => l.key !== key))}
              >
                Remove line {index + 1}
              </Button>
            )}
          </fieldset>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row wrap justify-end">
          <Button
            variant="outline"
            type="button"
            disabled={busy || lines.length >= 100}
            onClick={() => change([...lines, { key: crypto.randomUUID(), values: {} }])}
          >
            Add line
          </Button>
          <Button variant="ghost" type="button" onClick={close}>
            Cancel
          </Button>
          <Button disabled={busy}>Save draft</Button>
        </div>
      </form>
    </Dialog>
  )
}
