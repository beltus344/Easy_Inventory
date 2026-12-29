import { useState } from 'react'
import { toast } from 'sonner'
import { can } from '@/constants/access'
import { useUser, useSession } from '@/stores/session'
import { useData, useSave } from '@/hooks/useData'
import { locations, named, scoped, change, total, outstanding, type Row } from '@/types/domain'
import { message } from '@/api/interceptors'
import { Title, Tabs, Metrics, Confirm } from '@/components/shared/Common'
import { Table, amount, badge } from '@/components/tables/Table'
import { Editor, field, pick } from '@/components/forms/Editor'
import { Details } from '@/components/shared/Directory'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { money, today } from '@/utils/format'
import { move } from '../inventory/stock'
import { Settle } from '../payments/Ledger'
import { purchase, receive, reversePurchase } from './logic'
export default function Purchases() {
  const d = useData(),
    save = useSave(),
    write = can(useUser(), 'write:purchases'),
    location = useSession((s) => s.location)
  const [tab, set] = useState('All'),
    [form, open] = useState(false),
    [detail, view] = useState<Row>()
  const list = scoped(d.purchases, location),
    bills = list.filter((r) => r.status === 'Received')
  const fields = [
    field('name', 'Reference'),
    { ...field('date', 'Date', 'date'), initial: today() },
    pick('kind', 'Type', ['Purchase order', 'Purchase invoice']),
    pick('supplier', 'Supplier', d.suppliers),
    { ...pick('location', 'Receiving location', locations(d)), initial: location },
    pick(
      'product',
      'Product',
      d.products.filter((p) => p.status !== 'Archived'),
    ),
    { ...field('qty', 'Quantity', 'number'), min: 1 },
    field('price', 'Unit cost before GST (₹)', 'money'),
    pick('gst', 'GST (%)', ['0', '5', '12', '18', '28']),
  ]
  return (
    <div className="stack">
      <Title name="Purchases">{write && <Button onClick={() => open(true)}>New purchase</Button>}</Title>
      <Metrics
        items={[
          ['Purchases including GST', money(total(bills))],
          ['Input GST', money(total(bills, 'tax'))],
          ['Payable', money(bills.reduce((s, r) => s + outstanding(d, r), 0))],
        ]}
      />
      <Tabs
        values={['All', 'Purchase order', 'Purchase invoice', 'Purchase return', 'Payments']}
        value={tab}
        set={set}
      />
      {tab === 'Payments' ? (
        <Table
          title="Supplier payments"
          rows={scoped(d.payments, location).filter((r) => r.supplier)}
          cols={[['date', 'Date'], ['name', 'Invoice'], ['method', 'Method'], amount()]}
        />
      ) : (
        <Table
          title="Purchase history"
          rows={list
            .filter((r) => tab === 'All' || r.kind === tab)
            .map((r) => ({ ...r, partner: named(d.suppliers, r.supplier) }))}
          cols={[
            ['name', 'Reference'],
            ['date', 'Date'],
            ['partner', 'Supplier'],
            ['kind', 'Type'],
            badge(),
            amount('tax', 'GST'),
            amount(),
          ]}
          actions={(r) => (
            <>
              <Button size="sm" variant="ghost" onClick={() => view(r)}>
                Details
              </Button>
              {write &&
                (r.status === 'Ordered' ? (
                  <Confirm
                    label="Receive"
                    description="Receive all goods into stock and post invoice?"
                    run={() => save('Goods received', ...receive(d, r))}
                  />
                ) : (
                  <>
                    <Settle row={r} />
                    {r.kind === 'Purchase invoice' && !d.purchases.some((p) => p.original === r.id) && (
                      <Confirm
                        label="Return"
                        description="Reverse the entire purchase and reduce stock? Settle the resulting credit separately."
                        run={async () => {
                          try {
                            await save('Return recorded', ...reversePurchase(d, r))
                          } catch (e) {
                            toast.error(message(e))
                          }
                        }}
                      />
                    )}
                  </>
                ))}
            </>
          )}
        />
      )}
      {detail && (
        <Dialog title={detail.name} onClose={() => view(undefined)}>
          <Details
            row={detail}
            fields={[
              ...fields,
              field('ordered', 'Order date'),
              field('tax', 'GST', 'money'),
              field('amount', 'Total', 'money'),
            ]}
          />
        </Dialog>
      )}
      {form && (
        <Editor
          title="New purchase"
          fields={fields}
          onClose={() => open(false)}
          submit={(r) => {
            if (d.purchases.some((p) => p.name === r.name)) throw Error('Reference already exists.')
            const row = purchase(r)
            return save(
              'Purchase saved',
              change('purchases', row),
              ...(row.status === 'Ordered'
                ? []
                : move(d, r.location, r.product, +r.qty, 'Purchase invoice', r.id)),
            )
          }}
        />
      )}
    </div>
  )
}
