import { printDocument } from '@/hardware/printer'
import '../billing/print.css'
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
import { Receive } from './Receive'
import { purchase, approveOrder, reversePurchase } from './logic'
export default function Purchases() {
  const d = useData(),
    save = useSave(),
    user = useUser(),
    write = can(user, 'write:purchases'),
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
    { ...field('discountRate', 'Purchase discount (%)', 'number', true), step: 0.01, max: 100 },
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
            .map((r) => ({
              ...r,
              progress: r.kind === 'Purchase order' ? (r.received || '0') + ' / ' + r.qty : r.qty,
              partner: named(d.suppliers, r.supplier),
            }))}
          cols={[
            ['name', 'Reference'],
            ['date', 'Date'],
            ['partner', 'Supplier'],
            ['progress', 'Received'],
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
                  <>
                    {!r.approvedBy && (
                      <Confirm
                        label="Approve"
                        description="Approve this order for receiving?"
                        run={() =>
                          save(
                            'Order approved',
                            approveOrder(
                              d,
                              d.purchases.find((x) => x.id === r.id)!,
                              user.id,
                            ),
                          )
                        }
                      />
                    )}
                    <Receive order={d.purchases.find((x) => x.id === r.id)!} />
                  </>
                ) : (
                  r.status === 'Received' && (
                    <>
                      <Settle row={r} />
                      {r.kind === 'Purchase invoice' &&
                        !d.purchases.some((p) => p.original === r.id) && (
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
                  )
                ))}
            </>
          )}
        />
      )}
      {detail && (
        <Dialog title={detail.name} onClose={() => view(undefined)}>
          <article className="invoice">
            <h3>
              {detail.kind} · {detail.name}
            </h3>
            <p>Simulated purchase · Internal copy</p>
            <p>
              {detail.supplierName || detail.partner} ·{' '}
              {detail.productName || named(d.products, detail.product)} ·{' '}
              {detail.siteName || named(locations(d), detail.location)}
            </p>
            {!detail.supplierName && <p>Legacy record · Current names shown</p>}
            <Details
              row={detail}
              fields={[
                ...fields.filter((f) => !['supplier', 'product', 'location'].includes(f.key)),
                field('ordered', 'Order date'),
                field('batch', 'Batch'),
                field('expiry', 'Expiry'),
                field('approvedBy', 'Approved by'),
                field('receivedBy', 'Received by'),
                field('discount', 'Discount', 'money'),
                field('tax', 'GST', 'money'),
                field('amount', 'Total', 'money'),
              ]}
            />
          </article>
          <div className="row wrap no-print mt-3">
            {['A4', 'A5'].map((size) => (
              <Button variant="outline" key={size} onClick={() => printDocument(size)}>
                Print {size}
              </Button>
            ))}
          </div>
        </Dialog>
      )}
      {form && (
        <Editor
          title="New purchase"
          fields={fields}
          onClose={() => open(false)}
          submit={(r) => {
            if (d.purchases.some((p) => p.name === r.name)) throw Error('Reference already exists.')
            const sku = d.products.find((p) => p.id === r.product)!
            const row = purchase({
              ...r,
              supplierName: named(d.suppliers, r.supplier),
              productName: sku.name,
              siteName: named(locations(d), r.location),
              batch: sku.batch || '',
              expiry: sku.expiry || '',
            })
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
