import { useData, useSave } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import { change, type Row } from '@/types/domain'
import { Editor, field, pick } from '@/components/forms/Editor'
import { money, timeLabel } from '@/utils/format'
import { cashEvent, drawer, movementKinds, reconcile } from '../payments/cash'
export function Shift({
  shift,
  location,
  close,
  movement = false,
}: {
  shift?: Row
  location: string
  close: () => void
  movement?: boolean
}) {
  const d = useData(),
    save = useSave(),
    u = useUser()
  const expected = shift ? reconcile(shift, d.payments).expected : 0
  return (
    <Editor
      title={
        movement
          ? 'Record drawer movement'
          : shift
            ? 'Close shift · Expected ' + money(expected)
            : 'Open cashier shift'
      }
      fields={
        movement
          ? [
              pick('kind', 'Movement', movementKinds),
              { ...field('amount', 'Amount (₹)', 'money'), min: 0.01 },
              field('reason', 'Reason'),
            ]
          : [
              field(
                shift ? 'count' : 'opening',
                shift ? 'Counted cash (₹)' : 'Opening cash (₹)',
                'money',
              ),
            ]
      }
      onClose={close}
      submit={(r) => {
        if (!location) throw Error('Choose a selling site first.')
        if (movement) {
          if (!shift) throw Error('Open a shift first.')
          const updated = cashEvent(shift, r)
          if (reconcile(updated, d.payments).expected < 0) throw Error('Insufficient drawer cash.')
          return save(r.kind + ' · ' + r.reason, change('shifts', updated))
        }
        if (!shift)
          return save(
            'Shift opened',
            change('shifts', {
              ...r,
              ...drawer(u.id, location, r.id),
              name: u.name,
              status: 'Open',
              opened: timeLabel(),
            }),
          )
        const result = reconcile(shift, d.payments, r.count)
        return save(
          'Closed · ' + result.result + ' ' + money(result.variance!),
          change('shifts', {
            ...shift,
            count: r.count,
            expected: String(result.expected),
            variance: String(result.variance),
            result: result.result,
            closed: timeLabel(),
            status: 'Closed',
          }),
        )
      }}
    />
  )
}
