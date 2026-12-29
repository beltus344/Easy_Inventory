import { grams } from '../taxation/precision'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/shared/Common'
import { useData } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import { can } from '@/constants/access'
import { money, paise } from '@/utils/format'
import { message } from '@/api/interceptors'
import { documents } from '../sales/transactions'
import { calculate, splitTax, priceFor, type Cart } from '../taxation/calculation'
import type { useCart } from './useCart'
interface Props {
  problem: string
  totals?: ReturnType<typeof calculate>
  controller: ReturnType<typeof useCart>
  invoice?: boolean
  payable: boolean
  show: (v: string) => void
  checkout: () => void
  update: (id: string, qty: number, override?: number | null) => boolean | undefined
}
export function Basket({
  controller,
  problem,
  totals,
  invoice,
  payable,
  show,
  checkout,
  update,
}: Props) {
  const { cart, set, held, hold, clear } = controller
  const d = useData(),
    user = useUser()
  const customer = d.customers.find((c) => c.id === cart.customer)
  const patch = (values: Partial<Cart>) => set({ ...cart, ...values })
  return (
    <section className="panel stack basket" id="basket" tabIndex={-1} aria-label="Shopping cart">
      <div className="row between">
        <h2>Cart ({cart.items.length})</h2>
        <Button size="sm" variant="ghost" onClick={() => show('held')}>
          Held ({held.length})
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!cart.items.length}
          onClick={() => {
            hold()
            toast.info('Cart held')
          }}
        >
          Hold cart
        </Button>
      </div>
      {invoice && (
        <select
          aria-label="Document type"
          value={cart.kind}
          onChange={(e) => patch({ kind: e.target.value })}
        >
          {documents.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      )}
      <select
        aria-label="Customer"
        value={cart.customer}
        onChange={(e) => patch({ customer: e.target.value })}
      >
        <option value="">Walk-in customer</option>
        {d.customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {!cart.items.length && <p className="text-center py-8">Scan a barcode or select a product</p>}
      {cart.items.map((item) => {
        const p = d.products.find((r) => r.id === item.product)
        const catalog = p ? priceFor(p, customer) : 0
        const unitPrice = item.override ?? catalog
        return (
          <div key={item.product} className="stack cart-line">
            <div className="row between">
              <b>{p?.name || 'Unavailable item'}</b>
              <button aria-label="Remove item" onClick={() => update(item.product, 0)}>
                <Trash2 size={16} />
              </button>
            </div>
            <div className="row between">
              {p && can(user, 'override') ? (
                <input
                  key={cart.customer + ':' + unitPrice}
                  aria-label="Unit price"
                  type="number"
                  min={0}
                  step={0.01}
                  defaultValue={unitPrice / 100}
                  onBlur={(e) => {
                    try {
                      if (!e.target.validity.valid) throw Error('Invalid price.')
                      const entered = paise(e.target.value)
                      if (
                        entered !== unitPrice &&
                        !update(item.product, item.qty, entered === catalog ? null : entered)
                      )
                        e.target.value = String(unitPrice / 100)
                    } catch (err) {
                      e.target.value = String(unitPrice / 100)
                      toast.error(message(err))
                    }
                  }}
                />
              ) : (
                p && money(unitPrice)
              )}
              <div className="row">
                <Button
                  aria-label="Decrease"
                  variant="outline"
                  size="icon"
                  onClick={() => update(item.product, item.qty - 1)}
                >
                  <Minus />
                </Button>
                {item.qty}
                <Button
                  aria-label="Increase"
                  variant="outline"
                  size="icon"
                  onClick={() => update(item.product, item.qty + 1)}
                >
                  <Plus />
                </Button>
              </div>
            </div>
            <div className="row wrap">
              {p && item.override !== undefined && can(user, 'override') && (
                <button className="link" onClick={() => update(item.product, item.qty, null)}>
                  Use catalog price {money(catalog)}
                </button>
              )}
              {can(user, 'override') && (
                <label>
                  Line discount %
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={item.lineDiscount ?? ''}
                    onChange={(e) =>
                      patch({
                        items: cart.items.map((i) =>
                          i === item ? { ...i, lineDiscount: e.target.value } : i,
                        ),
                      })
                    }
                  />
                </label>
              )}
              {p?.unit?.toLowerCase() === 'g' && (
                <label>
                  Weight (kg)
                  <input
                    key={item.qty}
                    type="number"
                    min="0.001"
                    step="0.001"
                    defaultValue={item.qty / 1000}
                    onBlur={(e) => {
                      try {
                        if (!update(item.product, grams(e.target.value)))
                          e.target.value = String(item.qty / 1000)
                      } catch (err) {
                        toast.error(message(err))
                        e.target.value = String(item.qty / 1000)
                      }
                    }}
                  />
                  <small>Stock and price per gram</small>
                </label>
              )}
              {Number(p?.packSize) > 1 && (
                <Button
                  variant="outline"
                  onClick={() => update(item.product, item.qty + Number(p?.packSize))}
                >
                  Add pack of {p?.packSize}
                </Button>
              )}
            </div>
          </div>
        )
      })}
      <div className="row">
        <label>
          Discount %
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={cart.discount}
            placeholder="0"
            onChange={(e) => patch({ discount: e.target.value })}
          />
        </label>
        <label>
          Coupon
          <input
            value={cart.coupon}
            placeholder="Code"
            onChange={(e) => patch({ coupon: e.target.value })}
          />
        </label>
      </div>
      <div className="row">
        <select
          aria-label="Tax pricing"
          value={cart.taxMode}
          onChange={(e) => patch({ taxMode: e.target.value })}
        >
          <option value="Inclusive">GST included</option>
          <option value="Exclusive">GST extra</option>
        </select>
        <select
          aria-label="Tax region"
          value={cart.region}
          onChange={(e) => patch({ region: e.target.value })}
        >
          <option>Local</option>
          <option>Interstate</option>
        </select>
      </div>
      {problem && <p className="error">{problem}</p>}
      {totals && (
        <div>
          {totals.invalidCoupon && <p className="error">Invalid coupon</p>}
          <p className="row between">
            Discount <span>{money(totals.discount)}</span>
          </p>
          {Object.entries(splitTax(totals.tax, cart.region)).map(([k, n]) => (
            <p className="row between" key={k}>
              {k}
              <span>{money(n)}</span>
            </p>
          ))}
          <h2 className="row between mt-3">
            Total <span>{money(totals.amount)}</span>
          </h2>
        </div>
      )}
      <div className="checkout-strip">
        <button
          type="button"
          className="cart-jump"
          aria-label="Review cart"
          onClick={() => {
            const cart = document.getElementById('basket')
            cart?.focus({ preventScroll: true })
            cart?.scrollIntoView()
          }}
        >
          <small>{cart.items.reduce((n, item) => n + item.qty, 0)} units · View cart</small>
          <strong aria-live="polite">{totals ? money(totals.amount) : 'Check cart'}</strong>
        </button>
        <Button
          size="lg"
          disabled={!cart.items.length || !totals || totals.invalidCoupon}
          onClick={checkout}
        >
          {payable ? 'Checkout' : 'Review document'}
        </Button>
      </div>
      {!!cart.items.length && (
        <Confirm label="Cancel cart" description="Remove all items?" run={async () => clear()} />
      )}
    </section>
  )
}
