import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { asPaise, rupees } from '@/api/finance'
import { list, useCommand } from '@/api/masters'
import {
  paths,
  quantityInput,
  quantityText as qty,
  type Draft,
  type Section,
  type Site,
} from '@/api/stock'
import { message } from '@/api/interceptors'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { identity, StockLines, stockEntry, InvoicePicker } from './StockLines'
import { useUser } from '@/stores/session'
import type { Row } from '@/types/domain'

function Tracking({ row, prefix = '' }: { row?: Row; prefix?: string }) {
  if (!row) return null
  return (
    <>
      {['batch', 'both'].includes(row.tracking) && (
        <label>
          Batch
          <input required name={prefix + 'batch'} maxLength={80} />
        </label>
      )}
      {row.expiryTracking === 'true' && (
        <label>
          Expiry
          <input required type="date" name={prefix + 'expiry'} />
        </label>
      )}
      {['serial', 'both'].includes(row.tracking) && (
        <label>
          Serial number
          <input required name={prefix + 'serial'} maxLength={100} />
        </label>
      )}
    </>
  )
}
function Picker({
  name,
  track = false,
  prefix = '',
  supplier = false,
}: {
  name: string
  track?: boolean
  prefix?: string
  supplier?: boolean
}) {
  const user = useUser()
  const [search, find] = useState('')
  const [id, choose] = useState('')
  const resource = supplier ? 'Suppliers' : 'Products'
  const result = useQuery({
    queryKey: ['stock-picker', user.id, resource, search],
    queryFn: ({ signal }) => list(resource, { search, page_size: 50 }, signal),
    retry: false,
    staleTime: 0,
  })
  const row = result.data?.rows.find((r) => r.id === id)
  const label = supplier ? 'Supplier' : 'Product'
  return (
    <>
      <label>
        Find {label.toLowerCase()}
        <input
          type="search"
          value={search}
          onChange={(e) => {
            find(e.target.value)
            choose('')
          }}
          placeholder={supplier ? 'Name or code' : 'Name, SKU or barcode'}
        />
      </label>
      <label>
        {label}
        <select required name={name} value={row?.id ?? ''} onChange={(e) => choose(e.target.value)}>
          <option value="">{result.isPending ? 'Loading…' : 'Choose…'}</option>
          {result.data?.rows.map((r) => (
            <option key={r.id} value={r.id}>
              {supplier ? r.name : [r.sku, r.name, r.variant, r.unit].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      </label>
      {result.isError && <p role="alert">{message(result.error)}</p>}
      {result.data?.next && <p>Showing the first 50 matches. Narrow the search to find more.</p>}
      {result.data?.count === 0 && (
        <p>No matches. Check {resource.toLowerCase()} for an active record.</p>
      )}
      {track && <Tracking key={row?.id} row={row} prefix={prefix} />}
    </>
  )
}

const conditions = ['sellable', 'quarantined', 'damaged']
function Condition({
  name,
  current,
  initial = 'sellable',
}: {
  name: string
  current?: string
  initial?: string
}) {
  const targets = current && current !== 'sellable' ? [...conditions, 'written_off'] : conditions
  return (
    <label>
      {current ? 'Move to' : 'Condition'}
      <select required name={name} defaultValue={current ? '' : initial}>
        {current && <option value="">Choose…</option>}
        {targets
          .filter((c) => c !== current)
          .map((c) => (
            <option key={c} value={c}>
              {c.replace('_', ' ')}
            </option>
          ))}
      </select>
    </label>
  )
}
function Units({ name = 'quantity', label = 'Quantity' }: { name?: string; label?: string }) {
  return (
    <label>
      {label}
      <input name={name} inputMode="decimal" placeholder="0" required />
    </label>
  )
}
function PurchaseLine({ prefix, lines }: { prefix: string; lines?: Row[] }) {
  const [id, choose] = useState('')
  const line = lines?.find((l) => l.id === id)
  return (
    <div className="fields">
      {lines ? (
        <>
          <label>
            Order line
            <select required name={prefix + 'line'} value={id} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose…</option>
              {lines
                .filter((l) => l.ordered !== l.received)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} · {qty(l.received)} of {qty(l.ordered)} {l.unit} received
                  </option>
                ))}
            </select>
          </label>
          <Tracking key={id} row={line} prefix={prefix} />
          <Condition name={prefix + 'condition'} />
        </>
      ) : (
        <>
          <Picker name={prefix + 'sku'} />
          <label>
            Unit cost (₹)
            <input required name={prefix + 'cost'} inputMode="decimal" />
          </label>
        </>
      )}
      <Units name={prefix + 'quantity'} />
    </div>
  )
}
function Summary({ row, lines, details }: { row: Row; lines: Row[]; details: boolean }) {
  const user = useUser()
  return (
    <section className="panel stack">
      <strong>
        {[
          row.reference,
          row.orderReference,
          row.delivery,
          row.supplier_name,
          !lines.length && identity(row),
          row.state,
          row.kind,
        ]
          .filter(Boolean)
          .join(' · ')}
      </strong>
      {!lines.length && row.quantity && (
        <p>
          {qty(row.quantity)} {row.unit}
        </p>
      )}
      {row.requester && (
        <p>
          Requested by {row.requestedBy} {user.id === row.requester ? '(you)' : ''} ·{' '}
          {row.state === 'pending'
            ? row.observed
              ? 'Awaiting independent reconciliation'
              : 'Awaiting independent approval'
            : row.reviewedBy &&
              'Reviewed by ' + row.reviewedBy + ' · ' + new Date(row.reviewedAt).toLocaleString()}
        </p>
      )}
      {row.state === 'approved' && (
        <p>
          {row.destination ? 'Dispatch from the source location.' : 'Receive goods against this order.'}
        </p>
      )}
      {row.state === 'dispatched' && (
        <p>Receive outstanding quantities at the destination or report a discrepancy.</p>
      )}
      {row.reason && <p>{row.reason}</p>}
      {row.decision && <p>Review · {row.decision}</p>}
      {lines.map((l) => (
        <div key={l.id}>
          <strong>{identity(l)}</strong>
          {l.observed ? (
            <p>
              Expected {qty(l.expected)} · Counted {qty(l.observed)} · Variance {qty(l.variance)}{' '}
              {l.unit} · {l.note}
            </p>
          ) : l.requested ? (
            <>
              <p>
                {l.entered && qty(l.entered) + ' ' + l.enteredUnit + ' entered · '}Requested{' '}
                {qty(l.requested)} · Approved {l.approved ? qty(l.approved) : '—'} · Dispatched{' '}
                {qty(l.dispatched)} · In transit {qty(l.in_transit)} · Received {qty(l.received)}{' '}
                {l.unit}
              </p>
              {l.discrepancies && <p>Reported · {l.discrepancies}</p>}
            </>
          ) : l.ordered ? (
            <p>
              {qty(l.received)} of {qty(l.ordered)} {l.unit} received · ₹{rupees(l.unit_paise)} per{' '}
              {l.unit} · {l.tax_mode}
              {l.gst && ' · GST ' + qty(l.gst) + '%'}
            </p>
          ) : l.invoiced ? (
            <p>
              Received {qty(l.received)} · Invoiced {qty(l.invoiced)} {l.unit} · Agreed{' '}
              {l.agreedPaise ? '₹' + rupees(l.agreedPaise) : '—'} · Billed{' '}
              {l.rates
                ? l.rates
                    .split(', ')
                    .map((v) => '₹' + rupees(v))
                    .join(', ')
                : '—'}{' '}
              · {l.issues || 'Matched'}
            </p>
          ) : (
            <p>
              {qty(l.quantity)} {l.unit} · Agreed ₹{rupees(l.unitPaise)} per {l.unit}
              {l.returnable && ' · Remaining on receipt ' + qty(l.returnable)}
            </p>
          )}
        </div>
      ))}
      {details && (
        <div className="text-sm break-words">
          {row.delta && (
            <p>
              Change {qty(row.delta)} · Balance {qty(row.after)} {row.baseUnit} · Entered{' '}
              {qty(row.entered)} {row.unit}
            </p>
          )}
          {row.ledger && (
            <p>
              Ledger {qty(row.ledger)} · Latest {qty(row.latest)} · Transfer transit {qty(row.transit)} ·{' '}
              {row.legs} movements · {row.discrepancy === 'true' ? 'Investigate' : 'Consistent'}
            </p>
          )}
          {[
            'id',
            'version',
            'command',
            'actor',
            'created_at',
            'requester',
            'reviewer',
            'receipt',
            'draft',
          ].map(
            (k) =>
              row[k] && (
                <p key={k}>
                  {k.replace('_', ' ')} · {row[k]}
                </p>
              ),
          )}
        </div>
      )}
    </section>
  )
}

export function StockDialog({
  site,
  sites,
  tab,
  draft,
  close,
}: {
  site: Site
  sites: Site[]
  tab: Section
  draft: Draft
  close: () => void
}) {
  const { action, item } = draft
  const r = item?.row
  const creating = action === 'New order'
  const delivery = action === 'Receive' && tab === 'Orders'
  const count = action === 'Count'
  const adjust = action === 'Adjust' || action === 'Opening stock' || action === 'Stock in'
  const [rows, change] = useState<Row[]>(r ? [r] : [])
  const returning = action === 'Return goods'
  const report = action === 'Report discrepancy'
  const transferDecision = tab === 'Transfers' && (action === 'Approve' || action === 'Receive')
  const available =
    item?.lines.filter((l) =>
      returning
        ? qty(l.returnable) !== '0'
        : action === 'Approve' || (l.in_transit && qty(l.in_transit) !== '0'),
    ) ?? []
  const [keys, setKeys] = useState<string[]>(count && r ? [] : ['first'])
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const command = useCommand()
  const query = useQueryClient()
  const user = useUser()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const get = (k: string) => String(form.get(k) ?? '').trim()
    const tracking = (prefix = '') =>
      Object.fromEntries(
        ['batch', 'expiry', 'serial']
          .map((k) => [k, (adjust && r?.[k]) || get(prefix + k)])
          .filter(([, v]) => v),
      )
    const quantity = (prefix = '') => quantityInput(get(prefix + 'quantity'))
    const payload: Record<string, unknown> = {
      context: { site: site.id, branch: site.branch },
      reason: get('reason'),
    }
    let path: string = paths[tab]
    let version: string | undefined
    setBusy(true)
    fail('')
    try {
      if (creating || action === 'Receive' || returning) payload.reference = get('reference')
      if (count || action === 'Transfer') {
        path = count ? paths.Counts : paths.Transfers
        const lines: Record<string, unknown>[] = rows.map((row) => stockEntry(row, form, count))
        if (count)
          for (const k of keys)
            lines.push({
              sku: get(k + 'sku'),
              condition: get(k + 'condition'),
              expectedVersion: 0,
              quantity: quantity(k),
              note: get(k + 'note'),
              ...tracking(k),
            })
        if (!count) payload.destination = get('destination')
        payload.lines = lines
      } else if (adjust) {
        path = 'inventory/adjustments'
        Object.assign(payload, {
          sku: r?.sku || get('sku'),
          condition: r?.condition || get('condition') || 'sellable',
          expectedVersion: r ? Number(r.version) : 0,
          quantity: quantity(),
          ...tracking(),
          kind: action === 'Opening stock' ? 'opening' : action === 'Stock in' ? 'in' : get('kind'),
          unit: get('unit') || undefined,
        })
      } else if (action === 'Match invoice' && r) {
        path = paths.Matches
        const [draft, draftVersion] = get('draft').split('/')
        Object.assign(payload, { receipt: r.id, draft, draftVersion: Number(draftVersion) })
      } else if (returning && r) {
        path = paths.Returns
        payload.receipt = r.id
      } else if (r) {
        const operation =
          action === 'Cancel request' ? 'cancel' : report ? 'discrepancy' : action.toLowerCase()
        path += '/' + r.id + '/' + operation
        version = r.version
        if (action === 'Disposition')
          Object.assign(payload, { target: get('target'), quantity: quantity() })
        if (report)
          Object.assign(payload, { line: get('line'), kind: get('kind'), quantity: quantity() })
      }
      if (returning || transferDecision) {
        const values = available
          .filter((l) => get(l.id + 'quantity'))
          .map((l) =>
            returning
              ? { original: l.id, quantity: quantity(l.id), condition: get(l.id + 'condition') }
              : { line: l.id, quantity: quantity(l.id), unit: get(l.id + 'unit') || undefined },
          )
        if (!values.length) throw Error('Enter a quantity on at least one line.')
        payload.lines = values
      }

      if (creating) payload.supplier = get('supplier')
      if (creating || delivery)
        payload.lines = keys.map((k) =>
          creating
            ? { sku: get(k + 'sku'), quantity: quantity(k), unitPaise: asPaise(get(k + 'cost')) }
            : {
                line: get(k + 'line'),
                quantity: quantity(k),
                condition: get(k + 'condition'),
                ...tracking(k),
              },
        )
      await command(path, payload, version)
      await query.invalidateQueries({ queryKey: ['stock', user.id] })
      toast.success(action + ' saved')
      close()
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={action}
      description={site.name + ' · ' + site.code}
      wide={creating || delivery || returning || count || action === 'Transfer' || transferDecision}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <div className="stack">
        {action === 'Stock in' && (
          <p>
            Use this form for a new stock balance. To add to an existing balance, choose Adjust on its
            row.
          </p>
        )}
        {r?.destination && (
          <p>
            {sites.find((s) => s.id === r.site)?.name} →{' '}
            {sites.find((s) => s.id === r.destination)?.name}
          </p>
        )}
        {item && action !== 'Transfer' && !count && (
          <Summary row={item.row} lines={item.lines} details={action === 'Details'} />
        )}
        {action !== 'Details' && (
          <form className="stack" onSubmit={submit}>
            <div className="fields">
              {(creating || action === 'Receive' || returning) && (
                <label>
                  {creating ? 'Order reference' : returning ? 'Return reference' : 'Delivery reference'}
                  <input required name="reference" maxLength={80} />
                </label>
              )}
              {creating && <Picker supplier name="supplier" />}
              {adjust && !r && (
                <>
                  <Picker name="sku" track />
                  {action !== 'Stock in' && <Condition name="condition" />}
                </>
              )}
              {action === 'Adjust' && (
                <label>
                  Change
                  <select required name="kind">
                    <option value="in">Stock in</option>
                    <option value="out">Stock out</option>
                    <option value="set">Set final balance</option>
                  </select>
                </label>
              )}
              {action === 'Transfer' && (
                <label>
                  Destination
                  <select required name="destination" defaultValue="">
                    <option value="">Choose…</option>
                    {sites
                      .filter((s) => s.id !== site.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {s.code}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {action === 'Disposition' && <Condition current={r?.condition} name="target" />}
              {(adjust || action === 'Disposition' || report) && <Units />}
              {report && (
                <>
                  <label>
                    Transfer line
                    <select required name="line" defaultValue="">
                      <option value="">Choose a line…</option>
                      {available.map((l) => (
                        <option key={l.id} value={l.id}>
                          {identity(l)} · {qty(l.in_transit)} {l.unit} in transit
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Discrepancy
                    <select required name="kind">
                      <option value="shortage">Shortage</option>
                      <option value="damage">Damage</option>
                      <option value="excess">Excess</option>
                    </select>
                  </label>
                  <p>Record the difference in base units. This leaves transit quantities unchanged.</p>
                </>
              )}
              {adjust && (
                <label>
                  Unit code (optional)
                  <input name="unit" maxLength={24} placeholder={r?.unit || 'Default base unit'} />
                </label>
              )}
            </div>
            {(count || action === 'Transfer') && (
              <StockLines
                site={site}
                count={count}
                rows={rows}
                change={change}
                newLines={count ? keys.length : 0}
              />
            )}
            {action === 'Match invoice' && r && <InvoicePicker site={site} supplier={r.supplier} />}
            {(returning || transferDecision) && (
              <>
                {action !== 'Approve' && (
                  <p>
                    Leave a line blank to skip it.{' '}
                    {returning
                      ? 'Select the current stock condition. Approval removes goods without issuing a credit.'
                      : ''}
                  </p>
                )}
                {available.map((l) => (
                  <fieldset key={l.id} className="panel">
                    <legend>
                      {identity(l)} · {l.unit}
                    </legend>
                    <div className="fields">
                      <label>
                        {action === 'Approve'
                          ? 'Approved quantity'
                          : returning
                            ? 'Return quantity'
                            : 'Quantity'}
                        <input
                          name={l.id + 'quantity'}
                          inputMode="decimal"
                          required={action === 'Approve'}
                          defaultValue={action === 'Approve' ? qty(l.requested) : ''}
                          placeholder="0"
                        />
                      </label>
                      {returning && <Condition name={l.id + 'condition'} initial={l.condition} />}
                      {action === 'Receive' && (
                        <label>
                          Unit code (optional)
                          <input name={l.id + 'unit'} maxLength={24} placeholder={l.unit} />
                        </label>
                      )}
                    </div>
                  </fieldset>
                ))}
              </>
            )}
            {adjust && (
              <p>
                Authorized adjustments apply immediately with your reason. Use a count for independent
                reconciliation.
              </p>
            )}
            {(creating || delivery || count) && (
              <>
                {keys.map((k, i) => (
                  <fieldset className="panel stack" key={k}>
                    <legend>
                      {count ? 'New identity · expected 0 · line' : 'Line'} {i + 1}
                    </legend>
                    {count ? (
                      <div className="fields">
                        <Picker name={k + 'sku'} track prefix={k} />
                        <Condition name={k + 'condition'} />
                        <Units name={k + 'quantity'} label="Counted quantity" />
                        <label>
                          Count note
                          <input name={k + 'note'} maxLength={240} />
                        </label>
                      </div>
                    ) : (
                      <PurchaseLine prefix={k} lines={delivery ? item?.lines : undefined} />
                    )}
                    {(keys.length > 1 || (count && rows.length > 0)) && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setKeys(keys.filter((v) => v !== k))}
                      >
                        Remove line
                      </Button>
                    )}
                  </fieldset>
                ))}
                <Button
                  disabled={keys.length + (count ? rows.length : 0) >= 100}
                  variant="outline"
                  type="button"
                  onClick={() => setKeys([...keys, crypto.randomUUID()])}
                >
                  {count ? 'Add unlisted stock' : 'Add line'}
                </Button>
              </>
            )}
            {action === 'Disposition' && (
              <p>Physical write-off is final. It creates no accounting entry.</p>
            )}
            <label>
              Reason
              <input required maxLength={240} name="reason" />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="row justify-end">
              <Button type="button" variant="ghost" disabled={busy} onClick={close}>
                Close form
              </Button>
              <Button disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
            </div>
          </form>
        )}
      </div>
    </Dialog>
  )
}
