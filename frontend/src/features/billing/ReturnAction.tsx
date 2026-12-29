import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useData, useSave } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import { openShift } from '../payments/cash'
import { refund } from '../sales/transactions'
import { paid, type Row } from '@/types/domain'
import { money } from '@/utils/format'
import { message } from '@/api/interceptors'
export function ReturnAction({ row }: { row: Row }) {
  const d = useData(),
    user = useUser(),
    save = useSave()
  const [open, set] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState('')
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => set(true)}>
        Return
      </Button>
      {open && (
        <Dialog title={'Return · ' + row.name} onClose={() => set(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const reason = String(new FormData(e.currentTarget).get('reason'))
              lock(true)
              try {
                if (await save('Return recorded', ...refund(d, row, user.id, reason))) set(false)
              } catch (ex) {
                fail(message(ex))
              } finally {
                lock(false)
              }
            }}
          >
            <p>
              Restore all items and reverse {money(paid(d, row))} of recorded payments using their
              original methods. Simulation only.
            </p>
            <p>
              Cash refunds · {openShift(d, user.id, row.location) ? 'Current drawer' : 'Outside drawer'}
            </p>
            <label>
              Return reason
              <select name="reason" required>
                <option>Customer return</option>
                <option>Incorrect item</option>
                <option>Billing correction</option>
              </select>
            </label>
            <small>Partial allocation and provider refunds are unavailable.</small>
            {error && <p role="alert">{error}</p>}
            <div className="row justify-end">
              <Button type="button" variant="outline" onClick={() => set(false)}>
                Cancel
              </Button>
              <Button disabled={busy}>Confirm</Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
