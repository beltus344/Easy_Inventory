import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Tabs, Title } from '@/components/shared/Common'
import { useUser } from '@/stores/session'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import {
  context,
  adjustment,
  movement,
  returned,
  money,
  quantity,
  receipt,
  sale,
  shift,
  payment,
  refund,
  usePage,
  useRegisterCommand,
} from '@/api/register'
import { env } from '@/config'
import { Supervise } from './Offline'
import { printDocument } from '@/hardware/printer'
import '../billing/print.css'

export function Receipt({ id, close }: { id: string; close: () => void }) {
  const user = useUser()
  const result = useQuery({
    queryKey: ['receipt', user.id, id],
    queryFn: async ({ signal }) =>
      receipt.parse((await foundation.get('sales/' + id + '/', { signal })).data),
    retry: false,
  })
  const [size, choose] = useState('')
  const doc = result.data?.snapshot
  const paper = size || doc?.layout.thermal || '80mm'
  return (
    <Dialog title="Internal receipt" onClose={close} wide>
      {result.error ? (
        <p role="alert">
          {message(result.error)} <Button onClick={() => result.refetch()}>Retry</Button>
        </p>
      ) : !doc ? (
        <p>Retrieving sale…</p>
      ) : (
        <>
          <div className="row wrap no-print mb-4">
            <label>
              Paper
              <select value={paper} onChange={(e) => choose(e.target.value)}>
                {['A4', 'A5', '58mm', '80mm'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <Button onClick={() => printDocument(paper)}>Print receipt</Button>
          </div>
          <details className="no-print mb-4">
            <summary>Return eligibility in base units</summary>
            <p>Only full sales can be returned. Pending quantities are reserved for review.</p>
            {result.data?.returnLimits.map((l) => (
              <p key={l.line}>
                {l.sku} · Sold {quantity(l.sold)} · Pending {quantity(l.pending)} · Returned{' '}
                {quantity(l.returned)} · Remaining {quantity(l.remaining)}
              </p>
            ))}
          </details>
          <article
            className={'invoice ' + (paper.endsWith('mm') ? 'receipt' : '')}
            style={{ width: paper === 'A4' ? '190mm' : paper === 'A5' ? '128mm' : paper }}
          >
            {doc.business.logo && <img src={doc.business.logo} alt="Business logo" />}
            <h2>{doc.business.name}</h2>
            <p>{doc.business.address}</p>
            <h3>Internal receipt · No GST invoice</h3>
            <p>{doc.sale}</p>
            <p>{new Date(doc.finalizedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
            <p>
              {doc.operator} · {doc.terminal} · {doc.site}
            </p>
            <p>{doc.party?.name ?? 'Walk-in'}</p>
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.lines.map((l, i) => (
                  <tr key={i}>
                    <td>
                      {l.name} {l.variant} · {l.sku}
                      <br />
                      {money(l.rate)}/{l.unit}
                      {l.splits.map(
                        (s, n) =>
                          (s.batch || s.serial) && (
                            <div key={n}>
                              {[s.batch, s.serial, quantity(s.quantity)].filter(Boolean).join(' · ')}
                            </div>
                          ),
                      )}
                    </td>
                    <td>
                      {quantity(l.entered)} {l.enteredUnit}
                    </td>
                    <td>{money(l.gross)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <b>Total {money(doc.total)}</b>
            {doc.payments.map((p) => (
              <p key={p.method}>
                {p.method} {money(p.amount)} · {p.status}
                {p.method === 'Cash'
                  ? ' · Received ' + money(p.tendered) + ' · Change ' + money(p.change)
                  : ' · Manual entry'}
              </p>
            ))}
            <p>{doc.layout.footer}</p>
          </article>
        </>
      )}
    </Dialog>
  )
}

function Pager({ page, go, next }: { page: number; go: (n: number) => void; next: boolean }) {
  return (
    <div className="row wrap">
      <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
        Previous
      </Button>
      Page {page}
      <Button variant="outline" disabled={!next} onClick={() => go(page + 1)}>
        Next
      </Button>
    </div>
  )
}

export function Drawer({ id, close }: { id: string; close: () => void }) {
  const [page, go] = useState(1)
  const result = usePage('shifts/' + id + '/movements', movement, { page })
  return (
    <Dialog title="Cash movements" onClose={close}>
      <div className="stack">
        {result.error ? (
          <p role="alert">{message(result.error)}</p>
        ) : !result.data ? (
          <p>Loading cash movements…</p>
        ) : (
          result.data.results.map((row) => (
            <div key={row.id}>
              <div className="row between">
                <b>{row.kind}</b>
                {money(row.delta)}
              </div>
              <p>
                {new Date(row.created_at).toLocaleString()} · {row.reason}
              </p>
            </div>
          ))
        )}
        <Pager page={page} go={go} next={!!result.data?.next} />
      </div>
    </Dialog>
  )
}

type Decision = {
  path: string
  title: string
  values: Record<string, unknown>
  version?: number
  warning?: string
}
const settlementLabels = {
  awaiting_approval: 'Awaiting independent approval',
  cancelled: 'Cancelled after decline',
  cash_settled: 'Paid from the return drawer',
  mixed_blocked: 'Split settlement requires an approved allocation policy',
  awaiting_external_settlement: 'Awaiting external settlement. No refund verification received.',
}

const unresolved =
  'Goods only. Refunds remain outstanding. A reviewer can accept responsibility for a single UPI or card payment. Split payments block closing.'
const cash = 'The full amount will leave the requesting cashier’s open drawer upon approval.'
function Entry({
  title,
  children,
  actions,
}: {
  title: string
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <section className="panel row between wrap">
      <div className="min-w-0 break-words">
        <b>{title}</b>
        <div>{children}</div>
      </div>
      <div className="row wrap">{actions}</div>
    </section>
  )
}
export default function Sales() {
  const user = useUser()
  const [tab, set] = useState('Sales')
  const [page, go] = useState(1)
  const [invoice, view] = useState('')
  const [drawer, inspect] = useState('')
  const [decision, confirm] = useState<Decision>()
  const { run, busy } = useRegisterCommand()
  const mine = usePage('shifts', shift, { own: true, state: 'open' })
  const current = mine.data?.results[0]
  const sales = usePage('sales', sale, { page }, tab === 'Sales')
  const payments = usePage('payments', payment, { page }, tab === 'Payments')
  const returns = usePage(
    'returns',
    returned,
    { page, ...(tab === 'Outstanding' ? { state: 'unsettled' } : {}) },
    tab === 'Returns' || tab === 'Outstanding',
  )
  const refunds = usePage('refunds', refund, { page }, tab === 'Refunds')
  const shifts = usePage('shifts', shift, { page }, tab === 'Shifts')
  const adjustments = usePage('shifts/adjustments', adjustment, { page }, tab === 'Adjustments')
  const choices = {
    Sales: sales,
    Payments: payments,
    Returns: returns,
    Outstanding: returns,
    Refunds: refunds,
    Shifts: shifts,
    Adjustments: adjustments,
  }
  const active = choices[tab as keyof typeof choices]
  function review(
    row: {
      id: string
      operator: string
      version: number
      state: string
      terminal: string
      branch: string
      site: string
      shift?: string
    },
    path: string,
    warning?: string,
  ) {
    if (row.operator === user.id || !user.actions?.includes('pos_review') || row.state !== 'pending')
      return null
    return (path === 'shifts' ? ['approve'] : ['approve', 'decline']).map((verb) => (
      <Button
        key={verb}
        variant={verb === 'approve' ? 'default' : 'outline'}
        onClick={() =>
          confirm({
            title: verb === 'approve' ? 'Approve request' : 'Decline request',
            path: path + '/' + row.id + '/' + verb,
            values: { context: context(row), shift: row.shift },
            version: row.version,
            warning: verb === 'approve' ? warning : undefined,
          })
        }
      >
        {verb === 'approve' ? 'Approve' : 'Decline'}
      </Button>
    ))
  }
  return (
    <div className="stack">
      <Title name="Sales" note="Connected transactions · Manual electronic payments remain unverified.">
        <Button
          variant="outline"
          onClick={() => {
            void active.refetch()
            void mine.refetch()
          }}
        >
          Refresh
        </Button>
      </Title>
      <Tabs
        values={Object.keys(choices)}
        value={tab}
        set={(v) => {
          set(v)
          go(1)
        }}
      />
      {active.error ? (
        <p role="alert">{message(active.error)}</p>
      ) : !active.data ? (
        <p>Loading history…</p>
      ) : !active.data.count ? (
        <p>No records here yet.</p>
      ) : (
        <>
          {tab === 'Sales' &&
            sales.data?.results.map((s) => (
              <Entry
                key={s.id}
                title={money(s.total) + ' · ' + s.name + ' · ' + s.cashier}
                actions={
                  <>
                    <Button variant="outline" onClick={() => view(s.id)}>
                      Receipt
                    </Button>
                    {current &&
                      current.site === s.site &&
                      !s.returned &&
                      user.actions?.includes('return_request') && (
                        <Button
                          onClick={() =>
                            confirm({
                              path: 'returns',
                              title: 'Full sale return',
                              values: { context: context(current), shift: current.id, sale: s.id },
                              warning: s.status === 'paid' ? cash : unresolved,
                            })
                          }
                        >
                          Return sale
                        </Button>
                      )}
                  </>
                }
              >
                <p>
                  {new Date(s.created_at).toLocaleString()} ·{' '}
                  {s.status === 'paid' ? 'Cash paid' : 'Recorded · Unverified'}{' '}
                  {s.returned && ' · Return ' + s.returned}
                </p>
                {s.id}
              </Entry>
            ))}
          {tab === 'Shifts' &&
            shifts.data?.results.map((s) => (
              <Entry
                key={s.id}
                title={s.cashier + ' · ' + s.name + ' · ' + s.state}
                actions={
                  <>
                    <Button variant="outline" onClick={() => inspect(s.id)}>
                      Drawer
                    </Button>
                    {review(s, 'shifts')}
                    {env.VITE_ENABLE_OFFLINE &&
                      s.state === 'open' &&
                      s.operator !== user.id &&
                      user.actions?.includes('pos_review') && <Supervise shift={s} />}
                  </>
                }
              >
                <p>
                  {s.location} · {new Date(s.created_at).toLocaleString()} · Opening {money(s.opening)} ·
                  Expected {money(s.expected)}
                </p>
                {s.counted && (
                  <p>
                    Counted {money(s.counted)} · Variance {money(s.variance ?? '0')} · {s.notes}
                  </p>
                )}
              </Entry>
            ))}
          {tab === 'Adjustments' &&
            adjustments.data?.results.map((s) => (
              <Entry
                key={s.id}
                title={money(s.delta) + ' · ' + s.state}
                actions={review(s, 'shifts/adjustments')}
              >
                {s.cashier} · {s.name} · {s.reason}
              </Entry>
            ))}
          {(tab === 'Returns' || tab === 'Outstanding') &&
            returns.data?.results.map((s) => (
              <Entry
                key={s.id}
                title={money(s.total) + ' · ' + s.condition + ' · ' + s.state}
                actions={
                  <>
                    <Button variant="outline" onClick={() => view(s.sale)}>
                      Receipt
                    </Button>
                    {review(s, 'returns', s.settlement === 'paid' ? cash : unresolved)}
                    {s.transferable &&
                      s.operator !== user.id &&
                      user.actions?.includes('pos_review') &&
                      user.actions.includes('return_review') && (
                        <Button
                          onClick={() =>
                            confirm({
                              title: 'Accept refund responsibility',
                              path: 'returns/' + s.id + '/handover',
                              version: s.version,
                              values: { context: context(s), shift: s.shift },
                              warning:
                                'You will be responsible for following up on this outstanding electronic refund. No money will move. The cashier can reconcile the drawer.',
                            })
                          }
                        >
                          Accept handover
                        </Button>
                      )}
                  </>
                }
              >
                <p>
                  {s.cashier} · {s.name} · {s.reason}
                </p>
                <p>
                  Sale {s.sale} · Original shift {s.originalShift} · Return shift {s.shift}
                </p>
                <details>
                  <summary>Returned items and approval</summary>
                  {s.items.map((item) => (
                    <p key={item.line}>
                      {item.sku} · {quantity(item.quantity)} base units · {item.condition}
                    </p>
                  ))}
                  {s.reviewedBy && s.reviewedAt ? (
                    <p>
                      Reviewed by {s.reviewedBy} on {new Date(s.reviewedAt).toLocaleString()}
                    </p>
                  ) : (
                    <p>Awaiting a different authorized reviewer.</p>
                  )}
                </details>
                {s.obligations.map((o) => (
                  <p key={o.id}>
                    {o.method} · {money(o.amount)} ·{' '}
                    {o.state === 'approved' ? 'Refund outstanding' : 'Refund ' + o.state}
                    {' · '}
                    {settlementLabels[o.settlementStatus]}
                    {o.acceptedBy && (
                      <>
                        {' '}
                        · Responsibility accepted by {o.acceptedName || o.acceptedBy} on{' '}
                        {o.acceptedAt && new Date(o.acceptedAt).toLocaleString()}
                      </>
                    )}
                    <br />
                    Original payment {o.original} ·{' '}
                    {o.paymentStatus === 'unverified'
                      ? 'Manually recorded, unverified'
                      : 'Cash retained'}
                  </p>
                ))}
                {s.state === 'unsettled' && !s.obligations.some((o) => o.acceptedBy) && (
                  <p>{unresolved}</p>
                )}
              </Entry>
            ))}
          {tab === 'Payments' &&
            payments.data?.results.map((p) => (
              <Entry
                key={p.id}
                title={p.method + ' · ' + money(p.amount) + ' · ' + p.status}
                actions={
                  <Button variant="outline" onClick={() => view(p.sale)}>
                    Receipt
                  </Button>
                }
              >
                <p>
                  Allocated {money(p.allocated)} · {p.reference} · {p.sale}
                </p>
                <p>
                  Reserved for return {money(p.reserved)} · Refunded {money(p.refunded)} · Unreserved{' '}
                  {money(p.remaining)}
                </p>
              </Entry>
            ))}
          {tab === 'Refunds' &&
            refunds.data?.results.map((r) => (
              <Entry
                key={r.id}
                title={'Cash refunded · ' + money(r.amount)}
                actions={
                  <Button variant="outline" onClick={() => view(r.sale)}>
                    Receipt
                  </Button>
                }
              >
                Return {r.request}
              </Entry>
            ))}
        </>
      )}
      <Pager page={page} go={go} next={!!active.data?.next} />
      {drawer && <Drawer id={drawer} close={() => inspect('')} />}
      {invoice && <Receipt id={invoice} close={() => view('')} />}
      {decision && (
        <Dialog title={decision.title} onClose={() => !busy && confirm(undefined)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              if (
                await run(
                  decision.path,
                  { ...decision.values, ...Object.fromEntries(data) },
                  decision.version,
                )
              ) {
                confirm(undefined)
                toast.success(
                  decision.path === 'returns' ? 'Return submitted for review' : 'Decision recorded',
                )
              }
            }}
          >
            {decision.warning && <p>{decision.warning}</p>}
            {decision.path === 'returns' && (
              <label>
                Condition for all items
                <select name="condition">
                  <option value="quarantined">Quarantined</option>
                  <option value="damaged">Damaged</option>
                  <option value="sellable">Inspected and sellable</option>
                </select>
              </label>
            )}
            <label>
              Reason
              <input required maxLength={240} name="reason" />
            </label>
            <Button disabled={busy}>Confirm</Button>
          </form>
        </Dialog>
      )}
    </div>
  )
}
