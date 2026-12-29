import { csvCell, download } from '@/utils/files'
import { can } from '@/constants/access'
import { useUser } from '@/stores/session'
import { openShift, settlement } from './cash'
import { useState } from 'react'
import { useData, useSave } from '@/hooks/useData'
import { type Row, type Data, outstanding, change, isSale, sumsBy } from '@/types/domain'
import { Table, amount } from '@/components/tables/Table'
import { Editor, field, pick } from '@/components/forms/Editor'
import { Button } from '@/components/ui/button'
import { money } from '@/utils/format'
export function partnerBalances(d: Data, supplier: boolean) {
  const docs = supplier ? d.purchases.filter((p) => p.status === 'Received') : d.sales.filter(isSale)
  const paid = sumsBy(d.payments, 'document'),
    balances = new Map<string, number>()
  for (const r of docs) {
    const id = supplier ? r.supplier : r.customer
    // Reversals and their originals net together for the same counterparty.
    balances.set(id, (balances.get(id) || 0) + Number(r.amount) - (paid.get(r.id) || 0))
  }
  return balances
}
export function balance(d: Data, id: string, supplier: boolean) {
  return (
    supplier
      ? d.purchases.filter((r) => r.supplier === id && r.status === 'Received')
      : d.sales.filter((r) => r.customer === id && isSale(r))
  ).reduce((s, r) => s + outstanding(d, r), 0)
}
export function Settle({ row }: { row: Row }) {
  const d = useData(),
    save = useSave(),
    [open, show] = useState(false)
  const user = useUser(),
    shift = openShift(d, user.id, row.location)
  const due = outstanding(d, row)
  if (!can(user, row.supplier ? 'write:purchases' : 'write:billing')) return null
  if (row.supplier && d.purchases.some((p) => p.original === row.id)) return <span>Returned</span>
  if (!row.supplier && (row.original || d.sales.some((s) => s.original === row.id)))
    return <span>Reversed</span>
  if (!due) return <span className="tag">Settled</span>
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => show(true)}>
        {due < 0 ? 'Record refund' : row.supplier ? 'Pay supplier' : 'Collect'}
      </Button>
      {open && (
        <Editor
          title={
            'Record simulated payment · ' +
            money(due) +
            (shift ? ' · Cash to current drawer' : ' · Cash outside drawer')
          }
          onClose={() => show(false)}
          fields={[
            pick('method', 'Method', ['Cash', 'UPI', 'Card', 'Bank']),
            {
              ...field('amount', 'Payment (₹)', 'money'),
              min: 0.01,
              max: Math.abs(due) / 100,
              initial: String(Math.abs(due) / 100),
            },
          ]}
          submit={(p) => {
            if (+p.amount > Math.abs(due)) throw Error('Amount exceeds balance.')
            return save('Simulated payment recorded', change('payments', settlement(d, row, user.id, p)))
          }}
        />
      )}
    </>
  )
}
export function Ledger({ id, supplier, write }: { id: string; supplier: boolean; write: boolean }) {
  const d = useData(),
    field = supplier ? 'supplier' : 'customer'
  const bills = (
    supplier ? d.purchases.filter((r) => r.status === 'Received') : d.sales.filter(isSale)
  ).filter((r) => r[field] === id)
  return (
    <>
      <h3>Outstanding · {money(balance(d, id, supplier))}</h3>
      <Button
        variant="outline"
        onClick={() => {
          const ids = new Set(bills.map((b) => b.id))
          const payments = d.payments.filter((p) => ids.has(p.document))
          const entries = [
            ...bills.map((b) => [b.date, b.name, b.kind, b.amount, '', String(outstanding(d, b))]),
            ...payments.map((p) => [p.date, p.name, p.method, '', p.amount, '']),
          ]
          entries.sort((a, b) => a[0].localeCompare(b[0]))
          download(
            (supplier ? 'supplier' : 'customer') + '-statement.csv',
            [
              ['Date', 'Reference', 'Type', 'Billed (paise)', 'Paid (paise)', 'Open now (paise)'],
              ...entries,
              ['', 'Total outstanding', '', '', '', String(balance(d, id, supplier))],
            ]
              .map((row) => row.map(csvCell).join(','))
              .join('\r\n'),
          )
        }}
      >
        Export statement
      </Button>
      <Table
        title={supplier ? 'Purchase history' : 'Sales history'}
        rows={bills.map((r) => ({ ...r, due: String(outstanding(d, r)) }))}
        cols={[['name', 'Reference'], ['date', 'Date'], amount(), amount('due', 'Due')]}
        actions={write ? (r) => <Settle row={r} /> : undefined}
      />
      <Table
        title="Payment ledger"
        rows={d.payments.filter((r) => r[field] === id)}
        cols={[['name', 'Reference'], ['date', 'Date'], ['method', 'Method'], amount()]}
      />
    </>
  )
}
