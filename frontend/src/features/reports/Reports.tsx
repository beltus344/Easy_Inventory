import { valuation } from '../inventory/valuation'
import { reconcile } from '../payments/cash'
import { useState } from 'react'
import { subDays } from 'date-fns'
import { useData } from '@/hooks/useData'
import { useSession, useUser } from '@/stores/session'
import { can } from '@/constants/access'
import { Title, Range, Metrics } from '@/components/shared/Common'
import { type Col, Table, amount } from '@/components/tables/Table'
import { locations, named, scoped, total, isSale, sumsBy, type Row } from '@/types/domain'
import { today, money } from '@/utils/format'
import { books } from '../accounting/ledger'
import { attendanceCols } from '../attendance/time'
import { splitTax, gstSummary } from '../taxation/calculation'
export default function Reports() {
  const d = useData(),
    user = useUser(),
    site = useSession((s) => s.location)
  const [from, start] = useState(today(subDays(new Date(), 30))),
    [to, end] = useState(today())
  const range = (rows: Row[]) => scoped(rows, site).filter((r) => r.date >= from && r.date <= to)
  const sales = range(d.sales.filter(isSale)),
    bills = range(d.purchases.filter((r) => r.status === 'Received'))
  const stock = valuation(d, site)
  const gst = gstSummary(sales, bills)
  const tax = sales.map((s) => {
    const split = splitTax(Number(s.tax), s.region)
    return {
      ...s,
      cgst: String(split.CGST || 0),
      sgst: String(split.SGST || 0),
      igst: String(split.IGST || 0),
    }
  })
  const paid = sumsBy(d.payments, 'document')
  const returned = new Set(d.purchases.map((r) => r.original).filter(Boolean))
  const partners = (supplier: boolean) => {
    const totals = new Map<string, { amount: number; due: number }>()
    for (const r of supplier ? bills : sales) {
      const id = supplier ? r.supplier : r.customer
      const row = totals.get(id) ?? { amount: 0, due: 0 }
      row.amount += +r.amount
      if (!supplier || !returned.has(r.id))
        row.due +=
          (supplier && r.original ? -(paid.get(r.original) || 0) : +r.amount) - (paid.get(r.id) || 0)
      totals.set(id, row)
    }
    return (supplier ? d.suppliers : d.customers).map((p) => ({
      ...p,
      amount: String(totals.get(p.id)?.amount ?? 0),
      due: String(totals.get(p.id)?.due ?? 0),
    }))
  }
  const partnerCols: Col[] = [['name', 'Partner'], amount(), amount('due', 'Balance')]
  const base: Col[] = [
    ['name', 'Document'],
    ['date', 'Date'],
    ['location', 'Location', (r) => named(locations(d), r.location)],
    amount('tax', 'GST'),
    amount(),
  ]
  const options: Record<string, [Row[], Col[]]> = {}
  if (can(user, 'billing')) {
    options.Sales = [sales, base]
    options.GST = [
      tax,
      [
        ['name', 'Invoice'],
        ['date', 'Date'],
        amount('cgst', 'CGST'),
        amount('sgst', 'SGST'),
        amount('igst', 'IGST'),
        amount('tax', 'Output GST'),
      ],
    ]
    options.Customers = [partners(false), partnerCols]
    options.Cashiers = [
      range(d.shifts).map((s) => ({
        ...s,
        expected: s.expected || String(reconcile(s, d.payments).expected),
        amount: String(total(sales.filter((r) => r.shift === s.id))),
      })),
      [
        ['name', 'Cashier'],
        ['date', 'Date'],
        ['status', 'Status'],
        amount('opening', 'Opening'),
        amount('expected', 'Expected cash'),
        amount('count', 'Counted'),
        ['result', 'Reconciliation'],
        amount('variance', 'Difference'),
        amount('amount', 'Sales'),
      ],
    ]
  }
  if (can(user, 'purchases')) {
    options.Purchases = [bills, base]
    options.Suppliers = [partners(true), partnerCols]
  }
  if (can(user, 'inventory')) {
    options.Inventory = [
      range(d.movements),
      [
        ['date', 'Date'],
        ['product', 'Item', (r) => named(d.products, r.product)],
        ['name', 'Reason'],
        ['delta', 'Change'],
        ['qty', 'Balance'],
      ],
    ]
    options['Stock valuation'] = [
      stock,
      [['site', 'Location'], ['name', 'Product'], ['qty', 'Units'], amount('amount', 'Value')],
    ]
    options.Warehouses = [
      stock.filter((r) => d.warehouses.some((w) => w.id === r.location)),
      options['Stock valuation'][1],
    ]
  }
  if (can(user, 'accounting')) {
    options.Expenses = [
      range(d.entries.filter((r) => r.kind === 'Expense')),
      [['date', 'Date'], ['name', 'Expense'], amount()],
    ]
    options.Financial = [
      books(d, site, from, to).balances,
      [
        ['name', 'Account'],
        ['kind', 'Type'],
        amount('debit', 'Debit'),
        amount('credit', 'Credit'),
        amount('amount', 'Balance'),
      ],
    ]
  }
  if (can(user, 'attendance')) options.Attendance = [range(d.attendance), attendanceCols]
  const [choice, select] = useState(Object.keys(options)[0])
  if (!options[choice]) return <p>No reports available for these permissions.</p>
  const [rows, cols] = options[choice],
    current = ['Stock valuation', 'Warehouses'].includes(choice)
  return (
    <div className="stack">
      <Title
        name="Reports"
        note="Illustrative data · Select a location in the header. Financial results require backend validation."
      >
        {!current && <Range from={from} to={to} setFrom={start} setTo={end} />}
      </Title>
      <div className="row wrap">
        <label>
          Report
          <select value={choice} onChange={(e) => select(e.target.value)}>
            {Object.keys(options).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {current && <p>Current stock snapshot</p>}
      </div>
      {choice === 'GST' && (
        <Metrics
          items={[
            ['Output GST', money(gst.output)],
            ['Input GST', can(user, 'purchases') ? money(gst.input) : 'Restricted'],
            ['Net GST', can(user, 'purchases') ? money(gst.net) : 'Restricted'],
          ]}
        />
      )}
      {choice === 'GST' && (
        <p>Simulation only · Filing and input tax eligibility checks are unavailable.</p>
      )}
      <Table key={choice} title={choice} rows={rows} cols={cols} />
    </div>
  )
}
