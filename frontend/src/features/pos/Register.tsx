import { useState, useEffect, useRef, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { toast } from 'sonner'
import { Package, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Title } from '@/components/shared/Common'
import { useUser } from '@/stores/session'
import { foundation } from '@/api/client'
import { asPaise, rupees } from '@/api/finance'
import { message } from '@/api/interceptors'
import { list } from '@/api/masters'
import {
  context,
  activeDrawer,
  checkCheckout,
  held,
  money,
  offer,
  pageOf,
  quantity,
  shift,
  terminal,
  usePage,
  useRegisterCommand,
  type Line,
  type Shift,
} from '@/api/register'
import { env } from '@/config'
import { OfflineRegister } from './Offline'
import { Receipt, Drawer } from './Sales'
import { registerShortcuts } from './scanner'
import './pos.css'

type Cart = { cartId: string; cartVersion?: number; customer: string | null; lines: Line[] }
const fresh = (): Cart => ({ cartId: crypto.randomUUID(), lines: [], customer: null })
type Action = ReturnType<typeof useRegisterCommand>
const quoteSchema = z.object({ total: z.string(), gross: z.array(z.string()), tax: z.literal('0') })

export default function Register() {
  const tills = usePage('pos/terminals', terminal, { page_size: 100 })
  const shifts = usePage('shifts', shift, activeDrawer)
  const [id, select] = useState('')
  const [receipt, view] = useState('')
  const command = useRegisterCommand()
  const action = { ...command, busy: command.busy || shifts.isFetching || !!shifts.error }
  const current = shifts.data?.results[0]
  const options = tills.data?.results ?? []
  const choice = options.find((t) => t.id === id) ?? options[0]
  const error = tills.error ?? shifts.error
  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await action.run('shifts/open', {
        context: context(choice),
        opening: asPaise(String(new FormData(event.currentTarget).get('opening'))),
      })
    } catch (e) {
      toast.error(message(e))
    }
  }
  return (
    <div className="stack">
      <Title
        name="Point of sale"
        note="Local connected register · INR · Internal receipts only. GST, discounts, overrides and credit are disabled."
      />
      {error && (
        <p role="alert">
          {message(error)}{' '}
          <Button
            onClick={() => {
              void shifts.refetch()
              void tills.refetch()
            }}
          >
            Retry
          </Button>
        </p>
      )}
      {env.VITE_ENABLE_OFFLINE && current?.state === 'open' && (
        <OfflineRegister key={'offline-' + current.id} shift={current} view={view} />
      )}
      {!shifts.data || !tills.data ? (
        !error && <p>Loading register…</p>
      ) : current ? (
        current.checkouts.length ? (
          <Recovery
            key={current.checkouts[0].checkoutId}
            current={current}
            action={action}
            view={view}
          />
        ) : (
          <Counter
            key={current.id}
            current={current}
            action={action}
            view={view}
            refresh={async () => {
              const latest = await shifts.refetch()
              return !latest.isError && latest.data?.results[0]?.id === current.id
            }}
          />
        )
      ) : !choice ? (
        <p>No enabled terminal assigned. Contact your administrator.</p>
      ) : choice.registered ? (
        <p role="alert">Checkout is blocked for a GST-registered business.</p>
      ) : (
        <form onSubmit={open} className="panel stack">
          <h2>Open a cashier shift</h2>
          <div className="fields">
            <label>
              Selling location
              <select value={choice.id} onChange={(e) => select(e.target.value)}>
                {options.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name} · {t.location}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Opening cash (₹)
              <input name="opening" required inputMode="decimal" defaultValue="0" />
            </label>
          </div>
          <Button disabled={action.busy}>Open shift</Button>
        </form>
      )}
      {receipt && <Receipt id={receipt} close={() => view('')} />}
    </div>
  )
}

function Recovery({
  current,
  action,
  view,
}: {
  current: Shift
  action: Action
  view: (id: string) => void
}) {
  const attempt = current.checkouts[0]
  const status = useQuery({
    queryKey: ['register', current.operator, 'checkout', current.id, attempt.checkoutId],
    queryFn: () => checkCheckout(attempt),
    retry: false,
    staleTime: 0,
  })
  const outcome = status.data?.state
  async function resolve() {
    const result = await action.run('pos/resolve', {
      context: context(current),
      shift: current.id,
      ...attempt,
      outcome,
    })
    if (result?.resourceId === attempt.checkoutId) {
      if (outcome === 'saved') view(attempt.cartId)
      else toast.success('No sale recorded. Review the cart and any manual payment before trying again.')
    }
  }
  return (
    <section className="panel stack">
      <h2>Review previous checkout</h2>
      <p>
        Cart {attempt.cartId} · Command {attempt.checkoutId}
      </p>
      <p>
        Do not take another payment. Checkout and shift closing are paused until this result is
        confirmed.
      </p>
      {status.isFetching ? (
        <p role="status">Checking the server…</p>
      ) : status.error ? (
        <p role="alert">Unable to confirm this checkout. {message(status.error)}</p>
      ) : outcome === 'saved' ? (
        <p>Sale recorded. Confirm to open the original receipt.</p>
      ) : outcome === 'conflict' ? (
        <p role="alert">Sale declined. {status.data?.detail}</p>
      ) : (
        <p>
          No command found yet. Cancel this attempt to prevent delayed delivery. A completed sale cannot
          be cancelled here.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={action.busy || status.isFetching}
          onClick={() => void status.refetch()}
        >
          Check again
        </Button>
        {outcome && !status.error && (
          <Button disabled={action.busy || status.isFetching} onClick={() => void resolve()}>
            {outcome === 'saved'
              ? 'Confirm and open receipt'
              : outcome === 'conflict'
                ? 'Acknowledge conflict'
                : 'Cancel unreceived checkout'}
          </Button>
        )}
      </div>
    </section>
  )
}

function Counter({
  refresh,
  current,
  action,
  view,
}: {
  current: Shift
  action: Action
  view: (id: string) => void
  refresh: () => Promise<boolean>
}) {
  const user = useUser()
  const [cart, setCart] = useState(fresh)
  const [term, search] = useState('')
  const [page, go] = useState(1)
  const [customer, find] = useState('')
  const [panel, show] = useState('')
  const [feedback, say] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [scans, track] = useState(0)
  const [cartPage, heldPage] = useState(1)
  const { run } = action
  const busy = action.busy || scans > 0
  const scope = context(current)
  const base = { context: scope, shift: current.id }
  const open = current.state === 'open'
  const products = usePage('pos/products', offer, { ...scope, search: term, page }, open)
  const carts = usePage('pos/carts', held, { page: cartPage }, open)
  const buyers = useQuery({
    queryKey: ['records', 'Customers', user.id, 'register', customer],
    queryFn: ({ signal }) => list('Customers', { search: customer }, signal),
    enabled: open && !!customer,
  })
  const body = {
    ...base,
    ...cart,
    lines: cart.lines.map((l) => ({
      product: l.product,
      quantity: l.quantity,
      unit: l.unit,
      expectedPrice: l.expectedPrice,
      serial: l.serial,
      productVersion: l.productVersion,
    })),
  }
  const estimate = useQuery({
    queryKey: ['quote', user.id, body],
    queryFn: async ({ signal }) =>
      quoteSchema.parse((await foundation.post('pos/quote/', body, { signal })).data),
    retry: false,
    staleTime: 0,
    enabled: open && !!cart.lines.length,
  })
  const quote = cart.lines.length && !estimate.isError ? estimate.data : undefined
  const ready = !!quote && !busy && !estimate.isFetching
  useEffect(() => {
    if (action.busy) return
    return registerShortcuts(
      input,
      () => {
        search('')
        go(1)
        say('')
      },
      () => {
        if (ready) show('pay')
      },
    )
  }, [action.busy, ready])
  function add(p: z.infer<typeof offer>) {
    const price = p.price
    if (!price || p.blocked || quantity(p.available) === '0') {
      say(p.blocked || 'No sellable stock here.')
      return
    }
    const row: Line = {
      product: p.id,
      productVersion: p.version,
      quantity: '1',
      unit: p.unit,
      units: p.units,
      label: [p.name, p.variant, p.sku].filter(Boolean).join(' · '),
      expectedPrice: price,
      ...(p.serialized ? { serial: '' } : {}),
    }
    setCart((prev) => {
      const at = prev.lines.findIndex(
        (l) =>
          l.product === row.product &&
          l.unit === row.unit &&
          l.productVersion === row.productVersion &&
          l.serial === undefined &&
          /^\d{1,13}$/.test(l.quantity),
      )
      return {
        ...prev,
        lines:
          at === -1
            ? [...prev.lines, row]
            : prev.lines.map((l, i) =>
                i === at ? { ...l, quantity: String(BigInt(l.quantity) + 1n) } : l,
              ),
      }
    })
    say('Added ' + row.label)
  }
  async function scan(raw: string) {
    if (!raw.trim() || action.busy) return
    track((n) => n + 1)
    search('')
    go(1)
    try {
      const result = await pageOf('pos/products', offer, { ...scope, barcode: raw.trim() })
      if (result.count !== 1) throw Error('Scan an exact barcode.')
      add(result.results[0])
    } catch (e) {
      say(message(e))
    } finally {
      track((n) => n - 1)
    }
  }
  function change(i: number, values?: Partial<Line>) {
    setCart((prev) => ({
      ...prev,
      lines: values
        ? prev.lines.map((l, n) => (i === n ? { ...l, ...values } : l))
        : prev.lines.filter((_, n) => n !== i),
    }))
  }
  async function cancel() {
    if (cart.cartVersion && !(await run('pos/carts/' + cart.cartId + '/cancel', base, cart.cartVersion)))
      return
    setCart(fresh())
    show('')
  }
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const get = (key: string) => String(form.get(key))
    const path = 'shifts/' + current.id
    try {
      const result =
        panel === 'close'
          ? await run(
              path + '/close',
              { context: scope, counted: asPaise(get('counted')), notes: get('notes') },
              current.version,
            )
          : await run(path + '/movements', {
              context: scope,
              kind: get('kind'),
              direction: get('direction'),
              amount: asPaise(get('amount')),
              reason: get('reason'),
            })
      if (result) {
        toast.success(
          panel === 'close'
            ? 'Count submitted'
            : get('kind') === 'adjustment'
              ? 'Awaiting independent review'
              : 'Cash movement recorded',
        )
        show('')
      }
    } catch (e) {
      toast.error(message(e))
    }
  }
  if (!open)
    return (
      <p role="status">
        Count submitted for {current.name}. Variance {money(current.variance ?? '0')} awaits independent
        review.
      </p>
    )
  return (
    <>
      <div className="row wrap between">
        <b>
          {current.name} · {current.location} · Expected {money(current.expected)}
        </b>
        <div className="row wrap">
          <Button variant="outline" onClick={() => show('drawer')}>
            Drawer
          </Button>
          <Button variant="outline" onClick={() => show('cash')}>
            Move cash
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              heldPage(1)
              show('held')
            }}
          >
            Held carts ({carts.data?.count ?? 0})
          </Button>
          <Button
            variant="outline"
            disabled={busy || !!cart.lines.length || !!cart.cartVersion}
            onClick={async () => {
              if (await refresh()) show('close')
            }}
          >
            Close shift
          </Button>
        </div>
      </div>
      <div className="register">
        <section className="stack">
          <label>
            Search by name or SKU · F2
            <input
              ref={input}
              value={term}
              placeholder="Scan an exact barcode and press Enter"
              onChange={(e) => {
                search(e.target.value)
                go(1)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void scan(term)
                }
              }}
            />
          </label>
          <div className="row wrap between">
            <span className="scan-feedback" role="status">
              {feedback || 'F4 checkout · Escape clears search'}
            </span>
            <Button size="sm" variant="ghost" onClick={() => products.refetch()}>
              Refresh stock
            </Button>
          </div>
          {products.error ? (
            <p role="alert">{message(products.error)}</p>
          ) : products.isPending ? (
            <p>Loading products…</p>
          ) : !products.data?.count ? (
            <p>No matching products.</p>
          ) : (
            <div className="tiles">
              {products.data.results.map((p) => (
                <button
                  key={p.id}
                  className="panel"
                  onClick={() => add(p)}
                  disabled={busy || !!p.blocked || quantity(p.available) === '0'}
                >
                  <Package aria-hidden />
                  <b>
                    {p.name} {p.variant}
                  </b>
                  <small>
                    {p.sku} · {quantity(p.available)} {p.unit} available
                  </small>
                  {quantity(p.packSize) !== '1' && (
                    <small>
                      Pack · {quantity(p.packSize)} {p.unit}
                    </small>
                  )}
                  {p.blocked ? (
                    <span className="unavailable">{p.blocked}</span>
                  ) : (
                    <strong>
                      {money(p.price!)}/{p.unit}
                    </strong>
                  )}
                </button>
              ))}
            </div>
          )}
          <div className="row wrap">
            <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </Button>
            Page {page}
            <Button variant="outline" disabled={!products.data?.next} onClick={() => go(page + 1)}>
              Next
            </Button>
          </div>
        </section>
        <aside className="panel basket stack">
          <h2>Current cart</h2>
          <label>
            Find customer
            <input value={customer} onChange={(e) => find(e.target.value)} placeholder="Name or phone" />
          </label>
          {buyers.error && <p role="alert">{message(buyers.error)}</p>}
          <label>
            Customer
            <select
              value={cart.customer ?? ''}
              onChange={(e) => setCart({ ...cart, customer: e.target.value || null })}
            >
              <option value="">Walk-in</option>
              {cart.customer && !buyers.data?.rows.some((c) => c.id === cart.customer) && (
                <option value={cart.customer}>Selected · {cart.customer}</option>
              )}
              {buyers.data?.rows.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.phone}
                </option>
              ))}
            </select>
          </label>
          {!cart.lines.length && <p>Choose an item or scan its barcode.</p>}
          {cart.lines.map((l, i) => (
            <div key={i} className="stack cart-line">
              <div className="row between">
                <b>{l.label}</b>
                <button aria-label="Remove item" disabled={busy} onClick={() => change(i)}>
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="row wrap">
                <label>
                  Quantity
                  <input
                    inputMode="decimal"
                    value={l.quantity}
                    onChange={(e) => change(i, { quantity: e.target.value })}
                  />
                </label>
                <label>
                  Unit
                  <select value={l.unit} onChange={(e) => change(i, { unit: e.target.value })}>
                    {l.units.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </label>
              </div>
              {l.serial !== undefined && (
                <label>
                  Serial number
                  <input value={l.serial} onChange={(e) => change(i, { serial: e.target.value })} />
                </label>
              )}
              <div className="row between">
                <small>
                  {money(l.expectedPrice)} per {l.units[0]}
                </small>
                {quote && <b>{money(quote.gross[i])}</b>}
              </div>
            </div>
          ))}
          {estimate.error && (
            <p role="alert">
              {message(estimate.error)}{' '}
              <Button variant="outline" onClick={() => estimate.refetch()}>
                Recheck
              </Button>
            </p>
          )}
          <strong aria-live="polite">
            {quote
              ? 'Total ' + money(quote.total) + ' · No GST'
              : estimate.isFetching
                ? 'Checking stock and total…'
                : 'Awaiting server total'}
          </strong>
          <div className="row wrap">
            <Button
              variant="outline"
              disabled={!ready}
              onClick={async () => {
                if (await run('pos/carts', body)) {
                  setCart(fresh())
                  toast.success('Cart held without reserving stock')
                }
              }}
            >
              Hold cart
            </Button>
            <Button
              variant="ghost"
              disabled={busy || (!cart.cartVersion && !cart.lines.length)}
              onClick={() => show('cancel')}
            >
              Cancel cart
            </Button>
          </div>
          <Button size="lg" disabled={!ready} onClick={() => show('pay')}>
            Checkout
          </Button>
        </aside>
      </div>
      {panel === 'drawer' && <Drawer id={current.id} close={() => show('')} />}
      {panel === 'cancel' && (
        <Dialog title="Cancel this cart?" onClose={() => show('')}>
          <Button variant="destructive" disabled={busy} onClick={cancel}>
            Confirm cancellation
          </Button>
        </Dialog>
      )}
      {panel === 'held' && (
        <Dialog title="Held carts" onClose={() => show('')}>
          <div className="row between">
            <Button
              size="sm"
              variant="outline"
              disabled={cartPage === 1}
              onClick={() => heldPage(cartPage - 1)}
            >
              Previous
            </Button>
            Page {cartPage}
            <Button
              size="sm"
              variant="outline"
              disabled={!carts.data?.next}
              onClick={() => heldPage(cartPage + 1)}
            >
              Next
            </Button>
          </div>
          {carts.error ? (
            <p role="alert">{message(carts.error)}</p>
          ) : !carts.data?.count ? (
            <p>{carts.isPending ? 'Loading…' : 'No saved carts.'}</p>
          ) : (
            carts.data.results.map((c) => (
              <div className="panel stack" key={c.id}>
                <b>
                  {c.lines.map((l) => l.label).join(', ')} · {c.state}
                </b>
                <div className="row wrap">
                  <Button
                    disabled={busy || !!cart.lines.length || !!cart.cartVersion}
                    onClick={async () => {
                      const result = await run('pos/carts/' + c.id + '/resume', base, c.version)
                      if (result) {
                        setCart({
                          cartId: c.id,
                          cartVersion: result.version,
                          customer: c.customer,
                          lines: c.lines,
                        })
                        show('')
                      }
                    }}
                  >
                    Resume
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        (await run('pos/carts/' + c.id + '/cancel', base, c.version)) &&
                        cart.cartId === c.id
                      )
                        setCart(fresh())
                      heldPage(1)
                    }}
                  >
                    Cancel saved cart
                  </Button>
                </div>
              </div>
            ))
          )}
        </Dialog>
      )}
      {(panel === 'cash' || panel === 'close') && (
        <Dialog
          title={panel === 'cash' ? 'Move cash' : 'Reconcile drawer'}
          onClose={() => !busy && show('')}
        >
          <form onSubmit={handle} className="stack">
            {panel === 'cash' ? (
              <>
                <label>
                  Entry
                  <select name="kind">
                    <option value="cash">Deposit or withdrawal</option>
                    <option value="adjustment">Adjustment for independent review</option>
                  </select>
                </label>
                <label>
                  Direction
                  <select name="direction">
                    <option value="in">Cash in</option>
                    <option value="out">Cash out</option>
                  </select>
                </label>
                <label>
                  Amount (₹)
                  <input inputMode="decimal" name="amount" required />
                </label>
                <label>
                  Reason
                  <input name="reason" maxLength={240} required />
                </label>
              </>
            ) : (
              <>
                <p>Expected {money(current.expected)}. A difference requires independent approval.</p>
                <label>
                  Counted cash (₹)
                  <input name="counted" inputMode="decimal" required />
                </label>
                <label>
                  Closing notes
                  <input name="notes" maxLength={240} />
                </label>
              </>
            )}
            <Button disabled={busy}>{panel === 'cash' ? 'Submit movement' : 'Submit count'}</Button>
          </form>
        </Dialog>
      )}
      {panel === 'pay' && quote && (
        <Settlement
          total={quote.total}
          busy={busy}
          close={() => show('')}
          pay={async (tenders) => {
            const result = await run('pos/checkout', { ...body, tenders })
            if (result) {
              show('')
              setCart(fresh())
              find('')
              say('Sale recorded')
              view(result.resourceId)
            }
          }}
        />
      )}
    </>
  )
}

function Settlement({
  total,
  busy,
  close,
  pay,
}: {
  total: string
  busy: boolean
  close: () => void
  pay: (tenders: unknown[]) => Promise<void>
}) {
  const [ids] = useState(() => [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()])
  const [amounts, allocate] = useState([rupees(total), '', ''])
  const [cash, receive] = useState(rupees(total))
  const [error, fail] = useState('')
  const methods = ['Cash', 'UPI', 'Card']
  let remaining: bigint | undefined, change: bigint | undefined
  try {
    const values = amounts.map((v) => BigInt(asPaise(v || '0')))
    remaining = BigInt(total) - values.reduce((a, b) => a + b)
    change = values[0] ? BigInt(asPaise(cash || '0')) - values[0] : 0n
  } catch {
    remaining = undefined
  }
  return (
    <Dialog title="Settle sale" onClose={() => !busy && close()}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          try {
            const tenders = methods.flatMap((method, i) => {
              const amount = asPaise(amounts[i] || '0')
              return amount === '0'
                ? []
                : [
                    {
                      id: ids[i],
                      method,
                      amount,
                      ...(i ? { reference: data.get(method) } : { tendered: asPaise(cash) }),
                    },
                  ]
            })
            await pay(tenders)
          } catch (e) {
            fail(message(e))
          }
        }}
      >
        <strong>Payable {money(total)}</strong>
        <p>
          Enter allocations in rupees. UPI and card are manual, unverified records. Never enter card
          numbers or credentials.
        </p>
        {methods.map((m, i) => (
          <div key={m} className="fields">
            <label>
              {m} allocation
              <input
                inputMode="decimal"
                value={amounts[i]}
                onChange={(e) => allocate(amounts.map((a, n) => (i === n ? e.target.value : a)))}
              />
            </label>
            {i ? (
              <label>
                {m} reference
                <input
                  autoComplete="off"
                  name={m}
                  maxLength={40}
                  pattern="[A-Za-z0-9_\-]{6,40}"
                  required={!!amounts[i] && !/^0+(?:\.0+)?$/.test(amounts[i])}
                />
              </label>
            ) : (
              <label>
                Cash received
                <input inputMode="decimal" value={cash} onChange={(e) => receive(e.target.value)} />
              </label>
            )}
          </div>
        ))}
        <p role="status">
          {remaining === undefined
            ? 'Enter valid rupee amounts'
            : remaining !== 0n
              ? 'Remaining ' + money(String(remaining))
              : 'Change ' + money(String(change))}
        </p>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy || remaining !== 0n || change === undefined || change < 0n}>
          Record sale
        </Button>
      </form>
    </Dialog>
  )
}
