import { Link } from 'react-router-dom'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  assignedSites,
  stockPage,
  quantityText as qty,
  type Draft,
  type Operation,
  type Section,
  type Site,
} from '@/api/stock'
import { message } from '@/api/interceptors'
import { Title, Tabs } from '@/components/shared/Common'
import { Table, type Col } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { useUser } from '@/stores/session'
import type { Row } from '@/types/domain'
import { StockDialog } from './StockDialog'

const when: Col = ['created_at', 'Recorded', (r) => new Date(r.created_at).toLocaleString()]
const state: Col = ['state', 'Status']
const identity: Col = [
  'code',
  'SKU',
  (r) =>
    [r.code, r.batch && 'Batch ' + r.batch, r.serial && 'Serial ' + r.serial]
      .filter(Boolean)
      .join(' · '),
]
const amount = (key: string, label: string): Col => [
  key,
  label,
  (r) => qty(r[key]) + ' ' + (r.baseUnit || r.unit),
]
const requester: Col = ['requestedBy', 'Requested by']
const items: Col = ['items', 'Stock lines']
const columns: Record<Section, Col[]> = {
  Balances: [
    identity,
    ['name', 'Product'],
    [
      'condition',
      'Condition',
      (r) =>
        r.condition === 'sellable' && r.eligible === 'false' && qty(r.quantity) !== '0'
          ? 'Unavailable'
          : r.condition,
    ],
    ['expiry', 'Expiry'],
    amount('quantity', 'Quantity'),
  ],
  Movements: [
    when,
    identity,
    ['kind', 'Movement'],
    ['condition', 'Condition'],
    amount('delta', 'Change'),
    amount('after', 'Balance'),
    ['reason', 'Reason'],
  ],
  Counts: [when, items, requester, state],
  Transfers: [items, requester, state],
  Reconciliation: [
    identity,
    ['condition', 'Condition'],
    amount('quantity', 'On hand'),
    amount('ledger', 'Ledger'),
    amount('latest', 'Last balance'),
    ['legs', 'Movements'],
    ['discrepancy', 'Check', (r) => (r.discrepancy === 'true' ? 'Investigate' : 'Consistent')],
  ],
  Returns: [
    when,
    ['reference', 'Return'],
    ['supplier_name', 'Supplier'],
    ['delivery', 'Delivery'],
    requester,
    state,
  ],
  Matches: [
    when,
    ['reference', 'Draft invoice'],
    ['draft_version', 'Version'],
    ['orderReference', 'Order'],
    ['delivery', 'Delivery'],
    state,
  ],
  Orders: [when, ['reference', 'Order'], ['supplier_name', 'Supplier'], requester, state],
  Receipts: [
    when,
    ['reference', 'Delivery'],
    ['supplier_name', 'Supplier'],
    ['orderReference', 'Order'],
    ['reason', 'Notes'],
  ],
}

export default function Stockroom({ buying }: { buying: boolean }) {
  const user = useUser()
  const [tab, select] = useState<Section>(buying ? 'Orders' : 'Balances')
  const [location, choose] = useState('')
  const sites = useQuery({
    queryKey: ['stock-sites', user.id],
    queryFn: ({ signal }) => assignedSites(signal),
    retry: false,
    staleTime: 0,
  })
  const site = sites.data?.find((s) => s.id === location)
  return (
    <>
      <Title
        name={buying ? 'Purchases' : 'Inventory'}
        note={
          buying
            ? 'Record orders and physical deliveries. Supplier balances and posting are disabled.'
            : 'Quantities by stock location. Valuation is disabled.'
        }
      />
      <div className="row between wrap">
        <Tabs
          values={
            buying
              ? [
                  'Orders',
                  'Receipts',
                  'Returns',
                  ...(user.actions?.includes('document_read') ? ['Matches'] : []),
                ]
              : ['Balances', 'Movements', 'Counts', 'Transfers', 'Reconciliation']
          }
          value={tab}
          set={(s) => select(s as Section)}
        />
        <label>
          Stock location
          <select value={site?.id ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a location…</option>
            {sites.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.code}
              </option>
            ))}
          </select>
        </label>
      </div>
      {sites.isError ? (
        <p role="alert">
          {message(sites.error)} <Button onClick={() => sites.refetch()}>Retry</Button>
        </p>
      ) : !sites.data ? (
        <p role="status">Loading locations…</p>
      ) : site ? (
        <Register key={tab + site.id} tab={tab} sites={sites.data} site={site} />
      ) : (
        <p className="panel">
          {sites.data.length
            ? 'Choose the shop or warehouse to review.'
            : 'No active stock locations assigned.'}
        </p>
      )}
    </>
  )
}

function Register({ tab, sites, site }: { tab: Section; sites: Site[]; site: Site }) {
  const user = useUser()
  const [draft, open] = useState<Draft>()
  const [page, go] = useState(1)
  const [search, find] = useState('')
  const [eligible, filter] = useState(false)
  const data = useQuery({
    queryKey: ['stock', user.id, site.id, tab, page, search, eligible],
    queryFn: ({ signal }) =>
      stockPage(
        tab,
        {
          site: site.id,
          page,
          page_size: 20,
          search,
          ...(eligible ? { [tab === 'Reconciliation' ? 'issues' : 'eligible']: 'true' } : {}),
        },
        signal,
      ),
    retry: false,
    staleTime: 0,
  })
  const allow = (action: string) => user.actions?.includes(action)
  const place = (id: string) => sites.find((s) => s.id === id)?.name ?? '—'
  function actions(r: Row) {
    const current = data.data?.items.find((i) => i.row.id === r.id)
    function button(action: Operation) {
      return (
        <Button size="sm" variant="outline" onClick={() => open({ action, item: current })}>
          {action}
        </Button>
      )
    }
    const pending = r.state === 'pending'
    const independent = user.id !== r.requester
    const source = site.id === r.site
    const physical = !['transit', 'written_off'].includes(r.condition)
    return (
      <div className="row wrap">
        {button('Details')}
        {tab === 'Balances' && physical && (
          <>
            {allow('stock_adjust') && r.condition === 'sellable' && button('Adjust')}
            {allow('stock_count') && button('Count')}
            {allow('stock_dispose') && qty(r.quantity) !== '0' && button('Disposition')}
            {allow('transfer_request') &&
              r.eligible === 'true' &&
              sites.length > 1 &&
              button('Transfer')}
          </>
        )}
        {tab === 'Counts' && pending && (
          <>
            {allow('stock_reconcile') && independent && button('Reconcile')}
            {allow('stock_count') && button('Cancel request')}
          </>
        )}
        {tab === 'Transfers' && (
          <>
            {source && pending && independent && allow('transfer_approve') && button('Approve')}
            {source && r.state === 'approved' && allow('transfer_request') && button('Dispatch')}
            {source &&
              (pending || r.state === 'approved') &&
              allow('transfer_request') &&
              button('Cancel request')}
            {!source && r.state === 'dispatched' && allow('transfer_receive') && button('Receive')}
          </>
        )}
        {tab === 'Transfers' &&
          !source &&
          r.state === 'dispatched' &&
          allow('transfer_receive') &&
          button('Report discrepancy')}
        {tab === 'Receipts' &&
          allow('purchase_submit') &&
          allow('stock_adjust') &&
          current?.lines.some((l) => qty(l.returnable) !== '0') &&
          button('Return goods')}
        {tab === 'Receipts' &&
          allow('document_read') &&
          allow('document_write') &&
          button('Match invoice')}
        {tab === 'Returns' && pending && allow('stock_adjust') && (
          <>
            {independent && allow('purchase_approve') && button('Approve')}
            {allow('purchase_submit') && button('Cancel request')}
          </>
        )}
        {tab === 'Orders' && (
          <>
            {pending && independent && allow('purchase_approve') && button('Approve')}
            {(r.state === 'approved' || r.state === 'partial') &&
              allow('purchase_receive') &&
              button('Receive')}
            {(pending || r.state === 'approved') && allow('purchase_submit') && button('Cancel request')}
          </>
        )}
      </div>
    )
  }
  return (
    <>
      <div className="row between wrap">
        <div className="row wrap">
          <input
            type="search"
            aria-label={'Search ' + tab}
            placeholder={'Search ' + tab.toLowerCase()}
            value={search}
            onChange={(e) => {
              find(e.target.value)
              go(1)
            }}
          />
          {(tab === 'Balances' || tab === 'Reconciliation') && (
            <label className="row">
              <input
                type="checkbox"
                checked={eligible}
                onChange={(e) => {
                  filter(e.target.checked)
                  go(1)
                }}
              />
              {tab === 'Balances' ? 'Available only' : 'Discrepancies only'}
            </label>
          )}
          <Button variant="outline" onClick={() => data.refetch()}>
            Refresh
          </Button>
        </div>
        <div className="row wrap">
          {tab === 'Balances' && allow('stock_adjust') && (
            <>
              <Button variant="outline" onClick={() => open({ action: 'Opening stock' })}>
                Opening stock
              </Button>
              <Button onClick={() => open({ action: 'Stock in' })}>Stock in</Button>
            </>
          )}
          {tab === 'Counts' && allow('stock_count') && (
            <Button onClick={() => open({ action: 'Count' })}>Count new stock</Button>
          )}
          {tab === 'Orders' && allow('purchase_submit') && (
            <Button onClick={() => open({ action: 'New order' })}>New order</Button>
          )}
        </div>
      </div>
      {tab === 'Transfers' && (
        <p>Approve and dispatch at the source. Choose the destination to receive a delivery.</p>
      )}
      {tab === 'Balances' && (
        <p>
          Use Adjust for an existing balance. Expiring batches appear first for each SKU. Select the
          physical batch explicitly.
        </p>
      )}
      {['Orders', 'Transfers', 'Counts', 'Returns'].includes(tab) && (
        <p>
          Requests need an independent {tab === 'Counts' ? 'reconciliation' : 'approval'} by a Manager,
          Business Admin, Business Owner or Super Admin with access to the relevant locations. The
          requester cannot approve their own work. If working alone, ask the Business Owner to add a
          second authorized user in{' '}
          {allow('manage_access') ? (
            <Link className="link" to="/settings">
              Settings
            </Link>
          ) : (
            'Settings'
          )}
          .
        </p>
      )}
      {tab === 'Reconciliation' && (
        <p>
          Read-only check of movement totals, custody and transit. Investigate differences before
          requesting a count or authorized correction.
        </p>
      )}
      {tab === 'Matches' && (
        <p>
          Compare a supplier invoice draft from Receipts. Review differences in Details. Matching does
          not create a payable.
        </p>
      )}
      {tab === 'Returns' && (
        <p>Start from the original delivery in Receipts. Approval deducts physical stock only.</p>
      )}
      {data.isError ? (
        <p role="alert">{message(data.error)}</p>
      ) : !data.data ? (
        <p role="status">Loading records…</p>
      ) : (
        <>
          <Table
            compact
            title={tab}
            rows={data.data.items.map(({ row, lines }) => ({
              ...row,
              items: lines
                .map((l) =>
                  [
                    l.code,
                    l.batch,
                    l.serial,
                    l.observed
                      ? qty(l.observed) + ' of ' + qty(l.expected) + ' ' + l.unit + ' counted'
                      : l.requested
                        ? qty(l.requested) +
                          ' ' +
                          l.unit +
                          ' requested · ' +
                          qty(l.in_transit) +
                          ' in transit · ' +
                          qty(l.received) +
                          ' received'
                        : '',
                    l.discrepancies && 'Discrepancy reported',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                )
                .join(' / '),
            }))}
            cols={
              tab === 'Transfers'
                ? [
                    ['site', 'Route', (r) => place(r.site) + ' → ' + place(r.destination)],
                    ...columns[tab],
                  ]
                : columns[tab]
            }
            actions={actions}
            size={20}
          />
          <div className="row between">
            <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </Button>
            <p>
              Page {page} · {data.data.count} records
            </p>
            <Button variant="outline" disabled={!data.data.next} onClick={() => go(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
      {draft && (
        <StockDialog tab={tab} draft={draft} sites={sites} site={site} close={() => open(undefined)} />
      )}
    </>
  )
}
