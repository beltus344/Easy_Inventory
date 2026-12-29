import { valuation } from '../inventory/valuation'
import { useState } from 'react'
import { toast } from 'sonner'
import { can } from '@/constants/access'
import { registerSite, useUser, useSession } from '@/stores/session'
import { useData, useSave } from '@/hooks/useData'
import { locations, named, scoped, sumsBy, units, change, total, type Row } from '@/types/domain'
import { message } from '@/api/interceptors'
import { Title, Tabs, Metrics, Confirm } from '@/components/shared/Common'
import { Table, amount, badge } from '@/components/tables/Table'
import { Editor, field, pick } from '@/components/forms/Editor'
import { Button } from '@/components/ui/button'
import { money, today } from '@/utils/format'
import { move, approve } from './stock'
export default function Inventory() {
  const d = useData(),
    save = useSave(),
    user = useUser(),
    location = useSession((s) => s.location)
  const [tab, set] = useState('Overview'),
    [form, open] = useState(''),
    [editing, edit] = useState<{ product: string; location: string; balances: Map<string, number> }>(),
    [updated, showBalance] = useState<{ product: string; location: string }>()
  const write = can(user, 'write:inventory'),
    sites = locations(d),
    products = d.products.filter((p) => p.status !== 'Archived')
  const list = valuation(d, location),
    low = list.filter((r) => ['Low', 'Out of stock'].includes(r.status))
  const transfer = form === 'Request transfer'
  const activeSite = location || registerSite(user.id)
  const productsById = new Map(d.products.map((p) => [p.id, p.name])),
    day = today()
  const annotated = (r: Row) => ({
    ...r,
    item: productsById.get(r.product) || '—',
    site: named(sites, r.location),
    destination: named(sites, r.to),
  })
  return (
    <div className="stack">
      <Title name="Inventory">
        {write && (
          <>
            <Button variant="outline" onClick={() => open('Request transfer')}>
              Request transfer
            </Button>
            <Button onClick={() => open('Record movement')}>Record movement</Button>
          </>
        )}
      </Title>
      {updated && (
        <div className="panel row wrap between p-4" role="status">
          <span>
            {named(d.products, updated.product)} · {named(sites, updated.location)} ·{' '}
            <strong>{units(d, updated.location, updated.product)} units in stock</strong>
          </span>
          {updated.location !== location && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => useSession.getState().setLocation(updated.location)}
            >
              View {named(sites, updated.location)}
            </Button>
          )}
        </div>
      )}
      <Metrics
        items={[
          ['Units', total(list, 'qty')],
          ['Stock valuation', money(total(list))],
          ['Low or empty', low.length],
          ['Expired lots', list.filter((r) => r.expiry && r.expiry < day && +r.qty > 0).length],
        ]}
      />
      <Tabs
        value={tab}
        set={set}
        values={['Overview', 'Low stock', 'Batches & expiry', 'Movements', 'Audit', 'Transfers']}
      />
      {tab === 'Transfers' ? (
        <Table
          title="Transfers"
          rows={d.transfers
            .filter((r) => !location || [r.location, r.to].includes(location))
            .map(annotated)}
          cols={[
            ['date', 'Date'],
            ['item', 'Product'],
            ['site', 'From'],
            ['destination', 'To'],
            ['qty', 'Quantity'],
            badge(),
          ]}
          actions={
            write
              ? (r) =>
                  r.status === 'Pending' && (
                    <>
                      <Confirm
                        label="Approve"
                        description="Move stock between these locations?"
                        run={async () => {
                          try {
                            await save('Stock transferred', ...approve(d, r))
                          } catch (e) {
                            toast.error(message(e))
                          }
                        }}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          save('Transfer rejected', change('transfers', { ...r, status: 'Rejected' }))
                        }
                      >
                        Reject
                      </Button>
                    </>
                  )
              : undefined
          }
        />
      ) : ['Movements', 'Audit'].includes(tab) ? (
        <Table
          key={tab}
          title={tab}
          rows={scoped(d.movements, location)
            .filter((r) => tab !== 'Audit' || r.name === 'Audit')
            .map(annotated)}
          cols={[
            ['date', 'Date'],
            ['site', 'Location'],
            ['item', 'Product'],
            ['name', 'Reason'],
            ['delta', 'Change'],
            ['qty', 'Balance'],
            ['note', 'Notes'],
          ]}
        />
      ) : (
        <Table
          key={tab}
          title={tab}
          rows={
            tab === 'Low stock'
              ? low
              : tab === 'Overview'
                ? list
                : list.filter((r) => r.batch || r.expiry)
          }
          cols={[
            ['name', 'Product'],
            ['sku', 'SKU'],
            ['site', 'Location'],
            ['qty', 'Units'],
            badge(),
            ['min', 'Minimum'],
            ['reorder', 'Reorder at', (r) => r.reorder || r.min || '—'],
            amount('amount', 'Value'),
            ['batch', 'Batch'],
            ['expiry', 'Expiry'],
          ]}
          actions={
            write
              ? (r) =>
                  r.status !== 'Archived stock' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        edit({
                          product: r.product,
                          location: r.location,
                          balances: sumsBy(
                            d.stock.filter((s) => s.product === r.product),
                            'location',
                            'qty',
                          ),
                        })
                        open('Edit stock')
                      }}
                    >
                      Edit stock
                    </Button>
                  )
              : undefined
          }
        />
      )}
      {form && (
        <Editor
          title={form}
          onClose={() => {
            edit(undefined)
            open('')
          }}
          fields={[
            {
              ...pick(
                'product',
                'Product',
                products
                  .filter((p) => !editing || p.id === editing.product)
                  .map((p) => ({ ...p, name: p.name + ' · ' + p.sku })),
              ),
              initial: editing?.product,
            },
            {
              ...pick('location', transfer ? 'From' : 'Location', sites),
              initial: editing?.location || activeSite,
            },
            transfer
              ? pick('to', 'To', sites)
              : {
                  ...pick('kind', 'Reason', [
                    'Opening stock',
                    'Stock in',
                    'Stock out',
                    'Adjustment',
                    'Damaged',
                    'Wastage',
                    'Audit',
                  ]),
                  initial: editing ? 'Adjustment' : '',
                },
            {
              ...field(
                'qty',
                transfer ? 'Quantity' : 'Units (final count for opening, audit or adjustment)',
                'number',
              ),
              min: transfer ? 1 : 0,
            },
            field('note', 'Notes', undefined, true),
          ]}
          submit={async (r) => {
            if (!products.some((p) => p.id === r.product) || !sites.some((s) => s.id === r.location))
              throw Error('Select an active product and a valid location.')
            if (transfer) {
              if (r.to === r.location || +r.qty > units(d, r.location, r.product))
                throw Error('Check destination and available stock.')
              return save('Transfer requested', change('transfers', { ...r, status: 'Pending' }))
            }
            const current = units(d, r.location, r.product)
            const absolute = ['Opening stock', 'Adjustment', 'Audit'].includes(r.kind)
            if (absolute && editing && (editing.balances.get(r.location) ?? 0) !== current)
              throw Error('The stock balance changed. Reopen the row and review the new count.')
            if (!absolute && +r.qty === 0) throw Error('Enter a positive number of units to move.')
            const delta = absolute
              ? +r.qty - current
              : ['Stock out', 'Damaged', 'Wastage'].includes(r.kind)
                ? -Number(r.qty)
                : +r.qty
            const saved = await save(
              'Stock updated',
              ...move(d, r.location, r.product, delta, r.kind, '', r.note),
            )
            if (saved) {
              showBalance({ product: r.product, location: r.location })
              // A stock receipt can select the first site, but never move a pinned register.
              const session = useSession.getState()
              if (session.user === user && !session.location && !registerSite(user.id))
                session.setLocation(r.location)
            }
            return saved
          }}
        />
      )}
    </div>
  )
}
