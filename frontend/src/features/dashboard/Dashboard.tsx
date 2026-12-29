import { mock } from '@/config'
import { books } from '../accounting/ledger'
import { valuation } from '../inventory/valuation'
import { useState } from 'react'
import { subDays } from 'date-fns'
import { Link } from 'react-router-dom'
import { Monitor } from 'lucide-react'
import { useData } from '@/hooks/useData'
import { useSession, useUser } from '@/stores/session'
import { can } from '@/constants/access'
import { Title, Metrics, Range } from '@/components/shared/Common'
import { Trends } from '@/components/charts/Trends'
import { Table, amount } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { today, money } from '@/utils/format'
import { scoped, isSale, total, sumsBy, locations, type Row } from '@/types/domain'
export default function Dashboard() {
  const d = useData(),
    user = useUser(),
    location = useSession((s) => s.location)
  const [from, start] = useState(today(subDays(new Date(), 13))),
    [to, end] = useState(today())
  const range = (r: Row) => r.date >= from && r.date <= to
  const sales = scoped(d.sales, location).filter(isSale),
    period = sales.filter(range),
    bills = scoped(d.purchases, location).filter((r) => r.status === 'Received' && range(r)),
    payments = scoped(d.payments, location).filter((p) => !p.supplier && range(p))
  const products = d.products.filter((r) => r.status !== 'Archived'),
    balances = valuation(d, location)
  const finance = can(user, 'accounting') ? books(d, location, from, to) : null
  const selling = can(user, 'billing'),
    buying = can(user, 'purchases')
  const day = today(),
    paymentsByDocument = sumsBy(d.payments, 'document')
  const kpis: [string, string | number][] = []
  if (selling)
    kpis.push(
      ["Today's sales", money(total(sales.filter((r) => r.date === day)))],
      ['This month', money(total(sales.filter((r) => r.date.startsWith(day.slice(0, 7)))))],
      ['Sales in range', money(total(period))],
      [
        'Outstanding',
        money(period.reduce((s, r) => s + Number(r.amount) - (paymentsByDocument.get(r.id) || 0), 0)),
      ],
    )
  if (buying) kpis.push(['Total purchases', money(total(bills))])
  const summary: [string, string | number][] = [
    ['Products', products.length],
    ['Stock units', total(balances, 'qty')],
    ...(can(user, 'inventory') ? [['Stock value', money(total(balances))] as [string, string]] : []),
    ['Low by site', balances.filter((p) => p.status === 'Low').length],
    ['Empty by site', balances.filter((p) => p.status === 'Out of stock').length],
  ]
  if (selling) summary.push(['Customers', d.customers.length])
  if (can(user, 'accounting'))
    summary.push(['Expenses', money(finance!.expenses)], ['Estimated profit', money(finance!.profit)])
  return (
    <div className="stack">
      <Title
        name="Dashboard"
        note={'Welcome back, ' + user.name.split(' ')[0] + '. Here’s your business overview.'}
      >
        {mock && can(user, 'write:settings') && d.settings[0].setup !== 'Complete' && (
          <Link className="link" to="/settings?setup=1">
            Set up business
          </Link>
        )}
        <Range from={from} to={to} setFrom={start} setTo={end} />
        {can(user, 'pos') && (
          <Button asChild>
            <Link to="/pos">
              <Monitor />
              Open POS
            </Link>
          </Button>
        )}
      </Title>
      <Metrics items={kpis} />
      <Trends sales={period} bills={bills} payments={payments} />
      <Metrics items={summary} />
      <div className="charts">
        <Table
          title="Recent transactions"
          rows={[...period, ...bills].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)}
          cols={[['name', 'Reference'], ['date', 'Date'], ['kind', 'Type'], amount()]}
          compact
        />
        <Table
          title="Location performance"
          rows={locations(d)
            .filter((r) => !location || r.id === location)
            .map((r) => ({ ...r, amount: String(total(scoped(selling ? period : bills, r.id))) }))}
          cols={[['name', 'Location'], amount('amount', selling ? 'Sales' : 'Purchases')]}
          compact
        />
      </div>
    </div>
  )
}
