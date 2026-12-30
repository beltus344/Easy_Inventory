import { scanProduct, sellingSite } from './scanner'
import { openShift } from '../payments/cash'
import { Basket } from './Basket'
import { env } from '@/config'
import { persistSale } from '@/offline/repositories/sales'
import { useQueryClient } from '@tanstack/react-query'
import { key } from '@/hooks/useData'
import type { Data } from '@/types/domain'
import { useMemo, useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Maximize, Package, ScanBarcode } from 'lucide-react'
import { toast } from 'sonner'
import { useData, useSave } from '@/hooks/useData'
import { registerSite, useUser, useSession } from '@/stores/session'
import { can } from '@/constants/access'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Title, Tabs } from '@/components/shared/Common'
import { type Row, stockByProduct } from '@/types/domain'
import { money, today } from '@/utils/format'
import { message } from '@/api/interceptors'
import { expiredForSale, postsStock, buildSale, postings, type Sale } from '../sales/transactions'
import { calculate, priceFor, type Item } from '../taxation/calculation'
import { Preview } from '../billing/Preview'
import { Shift } from './Shift'
import { useCart } from './useCart'
import './pos.css'
type Props = { invoice?: boolean; exit?: () => void }
export default function Terminal(props: Props) {
  const location = useSession((s) => s.location),
    d = useData()
  const user = useUser()
  const site =
    location || registerSite(user.id) || d.settings[0]?.initialBranch || d.branches[0]?.id || ''
  const valid = !!sellingSite(d, site)
  useEffect(() => {
    if (valid && !location) useSession.getState().setLocation(site)
  }, [site, valid, location])
  if (!can(user, 'write:billing')) return <p>Billing permission is required to create a sale.</p>
  if (!props.invoice && !can(user, 'write:pos'))
    return <p>POS write permission is required to operate a register.</p>
  if (!valid)
    return <div role="alert">Choose a valid selling branch or linked warehouse in the header.</div>
  return <Register key={site} site={site} {...props} />
}
function Register({ site, invoice, exit }: Props & { site: string }) {
  const d = useData(),
    save = useSave(),
    user = useUser()
  const business = d.settings[0],
    kind = invoice ? 'GST invoice' : 'Sales receipt'
  const client = useQueryClient()
  const controller = useCart([user.id, site, kind].join(':'), business?.taxMode || 'Inclusive', kind)
  const { ready, key: cartKey, cart, set, held, resume, clear } = controller
  const [feedback, announce] = useState('')
  const [term, search] = useState(''),
    [category, filter] = useState(''),
    [panel, show] = useState(''),
    [method, pay] = useState(business?.payment || 'Cash'),
    [cash, portion] = useState(''),
    [receipt, print] = useState<Sale>(),
    [busy, lock] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const shift = openShift(d, user.id, site)
  const customer = d.customers.find((r) => r.id === cart.customer)
  const [limit, showMore] = useState(48)
  const day = today()
  const counts = useMemo(() => stockByProduct(d.stock, site), [d.stock, site])
  const available = (id: string) => counts.get(id) || 0
  const categories = useMemo(
    () => new Map(d.categories.filter((c) => c.kind === 'Category').map((c) => [c.id, c.name])),
    [d.categories],
  )
  const activeCategory = categories.has(category) ? category : ''
  const products = useMemo(
    () =>
      d.products.filter(
        (r) =>
          r.status !== 'Archived' &&
          (!activeCategory || r.category === activeCategory) &&
          [r.name, r.variant, r.sku, r.barcode, r.otherCodes]
            .join(' ')
            .toLowerCase()
            .includes(term.toLowerCase()),
      ),
    [activeCategory, d.products, term],
  )

  function update(id: string, qty: number, override?: number | null) {
    if (
      qty > 0 &&
      postsStock(cart) &&
      expiredForSale(
        d.products.find((p) => p.id === id),
        today(),
      )
    ) {
      toast.error('This product has expired.')
      return
    }
    const current = controller.current()
    const other = current.items.filter((l) => l.product !== id),
      existing = current.items.find((l) => l.product === id)
    const item: Item = {
      ...existing,
      product: id,
      qty,
      override: override === null ? undefined : (override ?? existing?.override),
    }
    if (
      qty > available(id) &&
      !['Quotation', 'Proforma invoice', 'Credit note', 'Debit note'].includes(cart.kind)
    ) {
      toast.error('Not enough stock.')
      return
    }
    set({ ...current, items: qty > 0 ? [...other, item] : other })
    return true
  }
  function add(p?: Row) {
    if (!p) {
      toast.error('No matching product.')
      return
    }
    if (!update(p.id, 1 + (controller.current().items.find((l) => l.product === p.id)?.qty || 0))) return
    announce('Added ' + p.sku + ' · ' + p.name)
    search('')
    input.current?.focus()
  }
  function checkout() {
    if (!invoice && !shift) {
      show('shift')
      return
    }
    show('pay')
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (panel || receipt || document.querySelector('[role=dialog]')) return
      if (e.key === 'Escape') {
        search('')
        announce('')
        input.current?.focus()
      }
      if (e.key === 'F2') {
        e.preventDefault()
        input.current?.focus()
      }
      if (e.key === 'F4') {
        e.preventDefault()
        if (cart.items.length) show(!invoice && !shift ? 'shift' : 'pay')
      }
      if (
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
      )
        input.current?.focus()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [panel, receipt, cart.items.length, invoice, shift])
  let totals: ReturnType<typeof calculate> | undefined,
    problem = ''
  try {
    totals = calculate(d, cart)
  } catch (e) {
    problem = message(e)
  }
  async function finish() {
    if (busy) return
    if (cart.items.some((i) => i.lineDiscount) && !can(user, 'override')) {
      toast.error('Override permission required for line discounts.')
      return
    }
    lock(true)
    try {
      if (!invoice && !shift) throw Error('This drawer has closed. Open a shift before checkout.')
      if (cart.items.some((item) => item.override !== undefined) && !can(user, 'override'))
        throw Error('Price override permission required. Remove repriced items first.')
      const sale = buildSale(d, cart, user.id, site, shift?.id || '', method, cash)
      if (env.VITE_ENABLE_OFFLINE) {
        const base = client.getQueryData<Data>(key(user.id))
        if (!base) throw Error('Workspace unavailable.')
        await persistSale(base, sale, cartKey)
        toast.info('Saved locally · simulated payment')
      }
      if (
        env.VITE_ENABLE_OFFLINE ||
        (await save('Document recorded · simulated payment', ...postings(d, sale)))
      ) {
        print(sale)
        clear()
        show('')
        portion('')
        pay(business?.payment || 'Cash')
      }
    } catch (e) {
      toast.error(message(e))
    } finally {
      lock(false)
    }
  }
  if (controller.failure)
    return (
      <div className="panel stack">
        <p role="alert">Cannot restore this cart. {controller.failure}</p>
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </div>
    )
  if (!ready) return <div className="skeleton" />
  const payable = !['Quotation', 'Proforma invoice', 'Credit note', 'Debit note'].includes(cart.kind)
  return (
    <div className="stack">
      <Title
        name={invoice ? 'Create invoice' : 'Point of sale'}
        note={
          (d.branches.find((r) => r.id === site) ?? d.warehouses.find((r) => r.id === site))?.name +
          ' · F2 search · F4 checkout'
        }
      >
        {invoice ? (
          <Button variant="outline" onClick={exit}>
            Back to billing
          </Button>
        ) : (
          <>
            <Button variant="outline" asChild>
              <Link to="/sales">Sales history</Link>
            </Button>
            {shift && (
              <Button variant="outline" onClick={() => show('movement')}>
                Cash movement
              </Button>
            )}
            <Button variant="outline" onClick={() => show('shift')}>
              {shift ? 'Close shift' : 'Open shift'}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Full screen"
              onClick={() => {
                ;(document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen()
                ).catch(() => toast.error('Full screen unavailable.'))
              }}
            >
              <Maximize />
            </Button>
          </>
        )}
      </Title>
      <div className="register">
        <section className="stack">
          <div className="with-icon">
            <ScanBarcode />
            <input
              ref={input}
              autoFocus
              placeholder="Search products or scan a barcode"
              aria-label="Scan barcode"
              value={term}
              onChange={(e) => {
                showMore(48)
                search(e.target.value)
                announce('')
              }}
              onKeyDown={(e) => {
                if (e.key === (business?.suffix || 'Enter') && term) {
                  e.preventDefault()
                  try {
                    add(scanProduct(d.products, e.currentTarget.value))
                  } catch (error) {
                    announce(message(error))
                    e.currentTarget.select()
                  }
                }
              }}
            />
          </div>
          <small className="scan-feedback" role="status">
            {feedback || 'Scan a full barcode or choose a matching tile.'}
          </small>
          <Tabs
            values={['', ...categories.keys()]}
            label={(id) => categories.get(id) ?? 'All'}
            value={activeCategory}
            set={(v) => {
              showMore(48)
              filter(v)
            }}
          />
          <div className="tiles">
            {products.slice(0, limit).map((p) => (
              <button
                className="panel"
                key={p.id}
                disabled={postsStock(cart) && (expiredForSale(p, day) || available(p.id) < 1)}
                onClick={() => add(p)}
              >
                {p.image ? <img src={p.image} alt="" /> : <Package />}
                <b>
                  {p.name} {p.variant}
                </b>
                <small className={expiredForSale(p, day) || available(p.id) < 1 ? 'unavailable' : ''}>
                  {p.sku} ·{' '}
                  {expiredForSale(p, day)
                    ? 'Expired'
                    : available(p.id) < 1
                      ? 'Out of stock'
                      : available(p.id) + ' left'}
                </small>
                <strong>{money(priceFor(p, customer))}</strong>
              </button>
            ))}
            {products.length > limit && (
              <Button variant="outline" onClick={() => showMore(limit + 48)}>
                Show more products
              </Button>
            )}
            {!products.length && <p>No products found</p>}
          </div>
        </section>
        <Basket
          controller={controller}
          problem={problem}
          totals={totals}
          invoice={invoice}
          payable={payable}
          show={show}
          checkout={checkout}
          update={update}
        />
      </div>
      {(panel === 'shift' || panel === 'movement') && (
        <Shift movement={panel === 'movement'} shift={shift} location={site} close={() => show('')} />
      )}
      {panel === 'held' && (
        <Dialog title="Held carts" onClose={() => show('')}>
          {!held.length && <p>No carts on hold.</p>}
          {held.map((c) => (
            <div className="row between mb-3" key={c.id}>
              {c.kind} · {c.items.length} items
              <Button
                onClick={() => {
                  resume(c)
                  show('')
                }}
              >
                Resume
              </Button>
            </div>
          ))}
        </Dialog>
      )}
      {panel === 'pay' && totals && (
        <Dialog title={cart.kind + ' · ' + money(totals.amount)} onClose={() => show('')}>
          <div className="stack">
            {!shift && payable && <p>Cash outside drawer · No open shift at this site.</p>}
            <p>Simulation only. No payment will be processed or verified.</p>
            {payable && (
              <>
                <label>
                  Payment method
                  <select value={method} onChange={(e) => pay(e.target.value)}>
                    {[
                      'Cash',
                      'UPI',
                      'Card',
                      'Split · Cash + UPI',
                      'Split · Cash + Card',
                      'On account',
                    ].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                {method.startsWith('Split') && (
                  <>
                    <label>
                      Cash portion (₹)
                      <input type="number" value={cash} onChange={(e) => portion(e.target.value)} />
                    </label>
                    <p>Remaining {money(totals.amount - Math.round(Number(cash) * 100))}</p>
                  </>
                )}
              </>
            )}
            <Button disabled={busy} onClick={finish}>
              {payable ? 'Record simulated sale' : 'Save document'}
            </Button>
          </div>
        </Dialog>
      )}
      {receipt && (
        <Preview
          {...receipt}
          thermal={!invoice}
          close={() => {
            print(undefined)
            input.current?.focus()
          }}
        />
      )}
    </div>
  )
}
