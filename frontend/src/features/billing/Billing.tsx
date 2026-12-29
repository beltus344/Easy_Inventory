import { useState } from 'react'
import { ReturnAction } from './ReturnAction'
import { useData } from '@/hooks/useData'
import { useUser, useSession } from '@/stores/session'
import { Title, Tabs } from '@/components/shared/Common'
import { Table, amount } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { type Row, sumsBy, scoped, isSale } from '@/types/domain'
import { can } from '@/constants/access'

import { Settle } from '../payments/Ledger'
import { postsStock } from '../sales/transactions'
import { Preview } from './Preview'
import Terminal from '../pos/Terminal'
export default function Billing({ history = false }: { history?: boolean }) {
  const d = useData(),
    user = useUser(),
    location = useSession((s) => s.location)
  const [view, set] = useState<Row>(),
    [newBill, open] = useState(false),
    [tab, select] = useState('Documents')
  const write = can(user, 'write:billing') && (!history || can(user, 'write:sales'))
  const names = new Map(d.customers.map((c) => [c.id, c.name])),
    reversed = new Set(d.sales.map((r) => r.original).filter(Boolean)),
    payments = sumsBy(d.payments, 'document')
  const outstanding = (r: Row) => Number(r.amount) - (payments.get(r.id) || 0)
  if (newBill) return <Terminal invoice exit={() => open(false)} />
  return (
    <div className="stack">
      <Title
        name={history ? 'Sales history' : 'Billing'}
        note="Simulated payments · No funds are transferred."
      >
        {write && <Button onClick={() => open(true)}>Create invoice</Button>}
      </Title>
      <Tabs values={['Documents', 'Payments', 'Returns']} value={tab} set={select} />
      {tab === 'Payments' ? (
        <Table
          title="Payment history"
          rows={scoped(d.payments, location).filter((p) => !p.supplier)}
          cols={[
            ['date', 'Date'],
            ['name', 'Invoice'],
            ['method', 'Method'],
            ['channel', 'Drawer assignment'],
            ['operator', 'Operator'],
            amount(),
          ]}
        />
      ) : (
        <Table
          title={history ? 'Sales' : 'Invoices & estimates'}
          rows={scoped(d.sales, location)
            .filter((r) => (tab === 'Returns' ? r.kind === 'Refund' : !history || isSale(r)))
            .map((r) => ({
              ...r,
              partner: r.customer ? names.get(r.customer) || '—' : 'Walk-in',
              state: r.original
                ? 'Reversal'
                : reversed.has(r.id)
                  ? 'Returned'
                  : !isSale(r)
                    ? 'Estimate'
                    : outstanding(r)
                      ? 'Open'
                      : 'Settled',
              due: isSale(r) && !r.original && !reversed.has(r.id) ? String(outstanding(r)) : '0',
            }))}
          cols={[
            ['name', 'Invoice'],
            ['date', 'Date'],
            ['kind', 'Type'],
            ['state', 'Status'],
            ...(tab === 'Returns' ? [['reason', 'Reason'] as [string, string]] : []),
            ['partner', 'Customer'],
            amount('tax', 'GST'),
            amount(),
            amount('due', 'Balance'),
          ]}
          actions={(r) => (
            <>
              <Button variant="outline" size="sm" onClick={() => set(r)}>
                Preview
              </Button>
              {write && isSale(r) && !r.original && !reversed.has(r.id) && (
                <>
                  <Settle row={r} />
                  {postsStock(r) && <ReturnAction row={r} />}
                </>
              )}
            </>
          )}
        />
      )}
      {view && <Preview sale={view} close={() => set(undefined)} />}
    </div>
  )
}
