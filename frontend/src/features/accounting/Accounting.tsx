import { useState } from 'react'
import { useUser, useSession } from '@/stores/session'
import { can } from '@/constants/access'
import { useData, useSave } from '@/hooks/useData'
import { Title, Tabs, Metrics } from '@/components/shared/Common'
import { Button } from '@/components/ui/button'
import { Table, amount } from '@/components/tables/Table'
import { Editor, field, nameField, pick } from '@/components/forms/Editor'
import { change, locations, named, total, record, type Row } from '@/types/domain'
import { money, today } from '@/utils/format'
import { books, validateEntry } from './ledger'
import { partnerBalances, Ledger } from '../payments/Ledger'
import { Dialog } from '@/components/ui/dialog'
export default function Accounting() {
  const d = useData(),
    save = useSave(),
    write = can(useUser(), 'write:accounting'),
    site = useSession((s) => s.location)
  const [tab, set] = useState('General ledger'),
    [form, open] = useState(''),
    [view, show] = useState<Row>()
  const b = books(d, site),
    account = form === 'Account',
    supplier = tab === 'Payables'
  const balances = partnerBalances(d, supplier)
  const banks = b.accounts.filter((a) => a.id === 'a1' || a.bank === 'Yes'),
    cash = ['a0', ...banks.map((r) => r.id)]
  const financial = ['Profit & loss', 'Balance sheet', 'Accounts', 'Bank accounts'].includes(tab)
  const entries = b.ledger.filter((r) =>
    tab === 'Cashbook'
      ? [r.debit, r.credit].includes('a0')
      : tab === 'Cash flow'
        ? cash.includes(r.debit) !== cash.includes(r.credit)
        : ['Income', 'Expense', 'Journal'].includes(tab)
          ? r.kind === tab
          : true,
  )
  const list = b.balances.filter((r) =>
    tab === 'Bank accounts'
      ? banks.some((a) => a.id === r.id)
      : tab === 'Accounts' || ['Income', 'Expense'].includes(r.kind) === (tab === 'Profit & loss'),
  )
  if (tab === 'Balance sheet')
    list.push(record({ name: 'Current earnings', kind: 'Equity', amount: String(b.profit) }))
  return (
    <div className="stack">
      <Title
        name="Accounting"
        note="Illustrative mock reports · Opening balances excluded. Requires validated backend accounting."
      >
        {write &&
          ['Income', 'Expense', 'Journal', 'Account'].map((k) => (
            <Button key={k} variant={k === 'Journal' ? 'default' : 'outline'} onClick={() => open(k)}>
              + {k}
            </Button>
          ))}
      </Title>
      <Metrics
        items={[
          ['Income', money(b.income)],
          ['Expenses', money(b.expenses)],
          ['Profit', money(b.profit)],
          ['Assets', money(b.assets)],
          ['Liabilities', money(b.liabilities)],
          ['Equity', money(b.equity)],
          ['Trial difference', money(total(b.balances, 'debit') - total(b.balances, 'credit'))],
        ]}
      />
      <Tabs
        value={tab}
        set={set}
        values={[
          'General ledger',
          'Cashbook',
          'Income',
          'Expense',
          'Journal',
          'Accounts',
          'Bank accounts',
          'Payables',
          'Receivables',
          'Profit & loss',
          'Balance sheet',
          'Cash flow',
        ]}
      />
      {['Payables', 'Receivables'].includes(tab) ? (
        <Table
          key={tab}
          title={tab + ' · all locations'}
          rows={(supplier ? d.suppliers : d.customers).map((r) => ({
            ...r,
            amount: String(balances.get(r.id) || 0),
          }))}
          cols={[['name', 'Account'], amount('amount', 'Outstanding')]}
          actions={(r) => (
            <Button size="sm" variant="outline" onClick={() => show(r)}>
              Ledger
            </Button>
          )}
        />
      ) : financial ? (
        <Table
          key={tab}
          title={tab}
          rows={list}
          cols={[
            ['name', 'Account'],
            ['kind', 'Type'],
            amount('debit', 'Debits'),
            amount('credit', 'Credits'),
            amount('amount', 'Balance'),
          ]}
        />
      ) : (
        <Table
          key={tab}
          title={tab}
          rows={entries.map((r) => ({
            ...r,
            dr: named(b.accounts, r.debit),
            cr: named(b.accounts, r.credit),
            flow: String((cash.includes(r.debit) ? 1 : -1) * Number(r.amount)),
          }))}
          cols={[
            ['date', 'Date'],
            ['name', 'Reference'],
            ['dr', 'Debit'],
            ['cr', 'Credit'],
            tab === 'Cash flow' ? amount('flow', 'Net flow') : amount(),
          ]}
        />
      )}
      {view && (
        <Dialog title={view.name} wide onClose={() => show(undefined)}>
          <Ledger id={view.id} supplier={supplier} write={write} />
        </Dialog>
      )}
      {form && (
        <Editor
          title={'New ' + form.toLowerCase()}
          fields={
            account
              ? [
                  nameField,
                  pick('kind', 'Account type', ['Asset', 'Liability', 'Income', 'Expense', 'Equity']),
                  pick('bank', 'Bank account', ['Yes', 'No']),
                  field('reference', 'Bank reference', undefined, true),
                ]
              : [
                  nameField,
                  { ...field('date', 'Date', 'date'), initial: today() },
                  { ...pick('location', 'Location', locations(d)), initial: site },
                  { ...field('amount', 'Amount (₹)', 'money'), min: 0.01 },
                  { ...pick('debit', 'Debit', b.accounts), initial: form === 'Expense' ? 'a4' : 'a0' },
                  { ...pick('credit', 'Credit', b.accounts), initial: form === 'Income' ? 'a2' : 'a0' },
                ]
          }
          onClose={() => open('')}
          submit={(r) => {
            if (account) {
              if (d.accounts.some((a) => a.name.toLowerCase() === r.name.toLowerCase()))
                throw Error('Account already exists.')
              if (r.bank === 'Yes' && r.kind !== 'Asset') throw Error('Bank accounts must be assets.')
              return save('Account created', change('accounts', r))
            }
            validateEntry(b.accounts, r, form)
            return save('Entry posted', change('entries', { ...r, kind: form }))
          }}
        />
      )}
    </div>
  )
}
