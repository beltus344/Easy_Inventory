import { type Data, type Row, record, scoped, isSale, total } from '@/types/domain'
export function books(d: Data, site: string, from = '', to = '9999-12-31') {
  const ledger: Row[] = []
  const add = (source: Row, debit: string, credit: string, n: number) => {
    if (!n || source.date < from || source.date > to || (site && source.location !== site)) return
    ledger.push(
      record(
        {
          name: source.name,
          date: source.date,
          location: source.location,
          kind: source.kind || source.method,
          amount: String(Math.abs(n)),
          debit: n > 0 ? debit : credit,
          credit: n > 0 ? credit : debit,
        },
        source.id + ':' + debit + ':' + credit,
      ),
    )
  }
  for (const r of d.entries) add(r, r.debit, r.credit, +r.amount)
  for (const s of d.sales.filter(isSale)) {
    add(s, 'ar', 'a2', +s.amount - Number(s.tax))
    add(s, 'ar', 'gst', +s.tax)
    add(s, 'cogs', 'inventory', +s.cost)
  }
  for (const p of d.purchases.filter((r) => r.status === 'Received')) {
    add(p, 'inventory', 'ap', +p.amount - Number(p.tax))
    add(p, 'input', 'ap', +p.tax)
  }
  for (const p of scoped(d.payments, site)) {
    const cash = p.method === 'Cash' ? 'a0' : 'a1'
    if (p.supplier) add(p, 'ap', cash, +p.amount)
    else add(p, cash, 'ar', +p.amount)
  }
  const accounts = [
    ...d.accounts,
    ...[
      ['ar', 'Accounts receivable', 'Asset'],
      ['ap', 'Accounts payable', 'Liability'],
      ['gst', 'Output GST', 'Liability'],
      ['input', 'Input GST', 'Asset'],
      ['inventory', 'Stock movements', 'Asset'],
      ['cogs', 'Cost of goods sold', 'Expense'],
    ].map(([id, name, kind]) => record({ name, kind }, id)),
  ]
  const balances: Row[] = accounts.map((a) => {
    const debit = total(ledger.filter((r) => r.debit === a.id)),
      credit = total(ledger.filter((r) => r.credit === a.id))
    return {
      ...a,
      debit: String(debit),
      credit: String(credit),
      amount: String((['Income', 'Liability', 'Equity'].includes(a.kind) ? -1 : 1) * (debit - credit)),
    }
  })
  const sum = (kind: string) => total(balances.filter((r) => r.kind === kind))
  const income = sum('Income'),
    expenses = sum('Expense'),
    profit = income - expenses,
    assets = sum('Asset'),
    liabilities = sum('Liability'),
    equity = sum('Equity') + profit
  return {
    accounts,
    balances,
    ledger: ledger.sort((a, b) => b.date.localeCompare(a.date)),
    income,
    expenses,
    profit,
    assets,
    liabilities,
    equity,
  }
}

export function validateEntry(accounts: Row[], row: Row, kind: string) {
  const debit = accounts.find((a) => a.id === row.debit),
    credit = accounts.find((a) => a.id === row.credit)
  if (!debit || !credit || debit === credit) throw Error('Choose distinct existing accounts.')
  if (!Number.isSafeInteger(+row.amount) || +row.amount <= 0) throw Error('Enter a positive amount.')
  if (kind === 'Expense' && debit.kind !== 'Expense') throw Error('Debit an expense account.')
  if (kind === 'Income' && credit.kind !== 'Income') throw Error('Credit an income account.')
}
