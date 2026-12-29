import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useData, useSave } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import type { Row } from '@/types/domain'
import { money } from '@/utils/format'
import { message } from '@/api/interceptors'
import { purchase, receivePart } from './logic'

export function Receive({ order }: { order: Row }) {
  const d = useData(),
    save = useSave(),
    user = useUser()
  const [selected, show] = useState<Row>(),
    [qty, set] = useState(''),
    [busy, lock] = useState(false),
    [error, fail] = useState('')
  const remaining = +order.qty - Number(order.received || 0)
  const valid = /^\d+$/.test(qty) && +qty > 0 && +qty <= remaining
  const preview = valid ? purchase({ ...order, qty }) : undefined
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          show(order)
          set(String(remaining))
          fail('')
        }}
      >
        Receive
      </Button>
      {selected && (
        <Dialog
          title={selected.approvedBy ? 'Receive goods' : 'Approve and receive goods'}
          onClose={() => show(undefined)}
        >
          <div className="stack">
            <p>
              {order.name} · {remaining} units remaining
            </p>
            <p>
              Batch {order.batch || '—'} · Expiry {order.expiry || '—'}
            </p>
            <label>
              Units received
              <input
                type="number"
                min={1}
                max={remaining}
                value={qty}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            {preview ? (
              <p>
                Discount {money(+preview.discount)} · GST {money(+preview.tax)} · Invoice{' '}
                {money(+preview.amount)}
              </p>
            ) : (
              <p role="alert">Enter a whole quantity within this order.</p>
            )}
            <p>
              Receiving updates stock and posts a simulated invoice. Each delivery rounds tax and
              discount independently.
            </p>
            {error && <p role="alert">{error}</p>}
            <Button
              disabled={!valid || busy}
              onClick={async () => {
                lock(true)
                try {
                  if (await save('Goods received', ...receivePart(d, selected, qty, user.id)))
                    show(undefined)
                } catch (e) {
                  fail(message(e))
                } finally {
                  lock(false)
                }
              }}
            >
              Confirm
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
