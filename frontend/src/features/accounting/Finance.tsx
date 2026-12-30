import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  choices,
  financePage,
  kinds,
  resources,
  rupees,
  type FinanceItem,
  type Section,
} from '@/api/finance'
import { useCommand } from '@/api/masters'
import { message } from '@/api/interceptors'
import { Editor, field, pick, nameField, type Field } from '@/components/forms/Editor'
import { Confirm, Title, Tabs } from '@/components/shared/Common'
import { Table, type Col } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useUser } from '@/stores/session'
import { record, type Row } from '@/types/domain'
import { DraftEditor } from './DraftEditor'

const definitions: Record<Section, { label: string; grant: string; cols: Col[]; note: string }> = {
  Accounts: {
    label: 'account',
    grant: 'chart_write',
    cols: [
      ['code', 'Code'],
      ['name', 'Name'],
      ['kind', 'Classification'],
      [
        'posting',
        'Use',
        (r) => (r.controlled === 'true' ? 'Controlled' : r.posting === 'true' ? 'Posting' : 'Group'),
      ],
    ],
    note: 'Create your own chart. Ledger balances and financial statements are pending integration.',
  },
  Periods: {
    label: 'period',
    grant: 'period_write',
    cols: [
      ['starts', 'First day'],
      ['ends', 'End (exclusive)'],
      ['state', 'Status'],
      ['reason', 'Closure reason'],
    ],
    note: 'The end date is excluded. Closed periods cannot be reopened.',
  },
  'Journal drafts': {
    label: 'journal draft',
    grant: 'journal_write',
    cols: [
      ['reference', 'Reference'],
      ['date', 'Date'],
      ['description', 'Description'],
      ['state', 'Status'],
    ],
    note: 'Drafts only. Posting, reversals and ledger reports are pending approval.',
  },
  'Financial audit': {
    label: 'event',
    grant: '',
    cols: [
      ['created_at', 'Time', (r) => new Date(r.created_at).toLocaleString()],
      ['action', 'Action'],
      ['entity', 'Record type'],
      ['entity_id', 'Record ID'],
      ['actor', 'Actor ID'],
    ],
    note: 'Configuration and draft events within your access.',
  },
  'Document drafts': {
    label: 'document draft',
    grant: 'document_write',
    cols: [
      ['reference', 'Reference'],
      ['date', 'Date'],
      ['kind', 'Type'],
      ['gross', 'Draft gross', (r) => '₹' + rupees(r.gross)],
      ['discount', 'Line discounts', (r) => '₹' + rupees(r.discount)],
    ],
    note: 'Drafts only. Tax, issuance, cancellation and payment processing are pending approval.',
  },
  'Print settings': {
    label: 'template',
    grant: 'document_settings',
    cols: [
      ['kind', 'Type'],
      ['paper', 'Invoice'],
      ['thermal', 'Receipt'],
      ['footer', 'Footer'],
      ['version', 'Version'],
    ],
    note: 'Document-specific preferences replace the installation layout for that type.',
  },
  'Number series': {
    label: 'series',
    grant: 'series_manage',
    cols: [
      ['kind', 'Type'],
      ['prefix', 'Prefix'],
      ['registration', 'Scope', (r) => (r.registration ? 'Registration' : 'Business')],
      ['next_value', 'Next counter'],
      ['status', 'Status', () => 'Inactive'],
    ],
    note: 'Inactive configuration only. A saved prefix cannot be edited. No numbers are issued.',
  },
}
export default function Finance({ billing }: { billing: boolean }) {
  const user = useUser()
  const [tab, select] = useState<Section>(billing ? 'Document drafts' : 'Accounts')
  const tabs: Section[] = billing
    ? ['Document drafts', 'Print settings', 'Number series']
    : ['Accounts', 'Periods', 'Journal drafts', 'Financial audit']
  const visible = tabs.filter((t) =>
    t === 'Financial audit'
      ? user.actions?.includes('finance_audit')
      : t === 'Number series' || t === 'Print settings'
        ? user.actions?.includes(definitions[t].grant)
        : true,
  )
  return (
    <div className="stack">
      <Title name={billing ? 'Billing' : 'Accounting'} note={definitions[tab].note} />
      <Tabs values={visible} value={tab} set={(s) => select(s as Section)} />
      <Records key={tab} tab={tab} />
    </div>
  )
}

type Edit = { item?: FinanceItem; closePeriod?: boolean }
function Records({ tab }: { tab: Section }) {
  const user = useUser()
  const client = useQueryClient()
  const send = useCommand()
  const [edit, open] = useState<Edit>()
  const [page, go] = useState(1)
  const [search, find] = useState('')
  const [branch, choose] = useState('')
  const path = resources[tab]
  const { label, grant, cols } = definitions[tab]
  const write = !!grant && user.actions?.includes(grant)
  const draft = tab === 'Document drafts' || tab === 'Journal drafts'
  const billing = tab === 'Document drafts'
  const data = useQuery({
    queryKey: ['finance', user.id, tab, page, search, branch],
    queryFn: ({ signal }) =>
      financePage(
        path,
        { page, page_size: 20, ...(search ? { search } : {}), ...(branch ? { branch } : {}) },
        signal,
      ),
  })
  const locations = useQuery({
    queryKey: ['finance-branches', user.id],
    queryFn: ({ signal }) => choices('branches', signal),
    enabled: draft || tab === 'Number series',
  })
  const refs = useQuery({
    queryKey: ['finance-choices', user.id, tab],
    enabled: !!edit,
    staleTime: 0,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const [accounts, windows] = await Promise.all([
        tab === 'Accounts' || tab === 'Journal drafts' ? choices(resources.Accounts, signal) : [],
        tab === 'Journal drafts'
          ? choices(resources.Periods, signal)
          : tab === 'Periods' || billing || tab === 'Number series'
            ? choices('accounting/years', signal)
            : [],
      ])
      return { accounts, windows: windows.filter((w) => !w.state || w.state === 'open') }
    },
  })
  const item = edit?.item
  const original = item?.row
  const accounts = refs.data?.accounts ?? []
  const posting = accounts.filter((r) => r.posting === 'true' && r.controlled !== 'true')
  const windows = refs.data?.windows ?? []
  const branches = locations.data ?? []
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['finance', user.id, tab] }),
      client.invalidateQueries({ queryKey: ['finance-choices'] }),
    ])
    open(undefined)
    find('')
    go(1)
    toast.success('Saved')
  }
  async function save(payload: Record<string, unknown>) {
    if (edit?.closePeriod && original)
      await send(path + '/' + original.id + '/close', {
        version: Number(original.version),
        reason: payload.reason,
      })
    else if (original)
      await send(
        path + '/' + original.id,
        payload,
        original.version,
        tab === 'Accounts' ? 'patch' : 'put',
      )
    else await send(path, payload)
    await refresh()
  }
  const fields: Field[] = edit?.closePeriod
    ? [field('reason', 'Closure reason · closing is permanent')]
    : tab === 'Accounts'
      ? [
          field('code', 'Account code'),
          nameField,
          pick('kind', 'Classification', ['asset', 'liability', 'equity', 'income', 'expense']),
          pick(
            'parent',
            'Parent group',
            accounts.filter((a) => a.posting === 'false' && a.id !== original?.id),
            true,
          ),
          pick('use', 'Account use', ['Group', 'Posting']),
        ]
      : tab === 'Periods'
        ? [
            pick('year', 'Financial year', windows),
            field('starts', 'First day', 'date'),
            field('ends', 'End date (exclusive)', 'date'),
          ]
        : tab === 'Number series'
          ? [
              pick('branch', 'Branch for scope', branches),
              pick('year', 'Financial year', windows),
              pick('kind', 'Document type', kinds),
              pick('scope', 'Scope', ['business', 'registration']),
              { ...field('prefix', 'Permanent prefix (uppercase)'), pattern: '[A-Z0-9_\\-]{1,20}' },
            ]
          : [
              pick('kind', 'Document type', original ? [original.kind] : kinds),
              pick('paper', 'Invoice paper', ['A4', 'A5']),
              pick('thermal', 'Thermal receipt', ['58mm', '80mm']),
              field('footer', 'Print footer', undefined, true),
            ]
  const close = () => open(undefined)
  const issue = refs.error || locations.error
  const loading =
    refs.isPending || refs.isFetching || ((draft || tab === 'Number series') && locations.isPending)
  const needsBooks = tab === 'Journal drafts' && (!windows.length || posting.length < 2)
  const fix = (row: Row) => data.data?.items.find((i) => i.row.id === row.id)
  return (
    <section className="stack">
      <div className="row wrap between">
        <div className="row wrap">
          {tab !== 'Financial audit' && tab !== 'Periods' && (
            <input
              type="search"
              aria-label={'Search ' + tab}
              placeholder={'Search ' + tab.toLowerCase()}
              value={search}
              onChange={(e) => {
                go(1)
                find(e.target.value)
              }}
            />
          )}
          {draft && (
            <select
              aria-label="Filter branch"
              value={branch}
              onChange={(e) => {
                go(1)
                choose(e.target.value)
              }}
            >
              <option value="">All assigned branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {write && <Button onClick={() => open({})}>Add {label}</Button>}
      </div>
      {data.isError ? (
        <p role="alert">
          {message(data.error)} <Button onClick={() => data.refetch()}>Retry</Button>
        </p>
      ) : !data.data ? (
        <p role="status">Loading {tab.toLowerCase()}…</p>
      ) : (
        <>
          <Table
            compact
            title={tab}
            size={20}
            rows={data.data.items.map((i) => i.row)}
            cols={
              draft
                ? [
                    ...cols,
                    ['branch', 'Branch', (r) => branches.find((b) => b.id === r.branch)?.name ?? '—'],
                  ]
                : cols
            }
            actions={
              write && tab !== 'Number series'
                ? (r) =>
                    tab === 'Periods'
                      ? r.state === 'open' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => open({ item: fix(r), closePeriod: true })}
                          >
                            Close period
                          </Button>
                        )
                      : r.controlled !== 'true' && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => open({ item: fix(r) })}>
                              Edit
                            </Button>
                            {tab === 'Accounts' && (
                              <Confirm
                                label="Archive"
                                description={'Archive ' + r.name + '?'}
                                run={async () => {
                                  try {
                                    await send(path + '/' + r.id + '/archive', {
                                      reason: 'Archived in chart',
                                      version: Number(r.version),
                                    })
                                    await refresh()
                                    return true
                                  } catch (e) {
                                    toast.error(message(e))
                                    return false
                                  }
                                }}
                              />
                            )}
                          </>
                        )
                : undefined
            }
          />
          <div className="row wrap justify-end">
            <small>
              {data.data.count} records · Page {page}
            </small>
            <Button disabled={page === 1} variant="outline" onClick={() => go(page - 1)}>
              Previous
            </Button>
            <Button disabled={!data.data.next} variant="outline" onClick={() => go(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
      {edit &&
        (issue ? (
          <Dialog title="Unable to load choices" onClose={close}>
            <p role="alert">{message(issue)}</p>
          </Dialog>
        ) : loading ? (
          <p role="status">Loading choices…</p>
        ) : needsBooks ? (
          <Dialog title="Prepare the books" onClose={close}>
            <p>Create an open period and two eligible posting accounts first.</p>
          </Dialog>
        ) : draft ? (
          <DraftEditor
            item={item}
            branches={branch && !item ? branches.filter((b) => b.id === branch) : branches}
            windows={windows}
            accounts={posting}
            billing={billing}
            close={close}
            save={save}
          />
        ) : (
          <Editor
            title={edit.closePeriod ? 'Close period' : (original ? 'Edit ' : 'Add ') + label}
            fields={fields}
            initial={
              original && !edit.closePeriod
                ? record({ ...original, use: original.posting === 'true' ? 'Posting' : 'Group' })
                : undefined
            }
            onClose={close}
            submit={async (row) => {
              const payload: Record<string, unknown> = Object.fromEntries(
                fields.map((f) => [f.key, row[f.key]]),
              )
              if (tab === 'Accounts') {
                delete payload.use
                payload.posting = row.use === 'Posting'
                payload.parent = row.parent || null
              }
              if (tab === 'Number series') {
                delete payload.branch
                payload.context = { branch: row.branch }
              }
              await save(payload)
              return true
            }}
          />
        ))}
    </section>
  )
}
