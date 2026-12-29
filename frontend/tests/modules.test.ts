import { it, expect } from 'vitest'
import { record, change } from '@/types/domain'
import { accounts } from '@/mocks/fixtures/users'
import { seed } from '@/mocks/fixtures/workspace'
import { commit, visible } from '@/mocks/handlers/data'
import { refund } from '@/features/sales/transactions'
import { settlement } from '@/features/payments/cash'
import { gstSummary, calculate, emptyCart } from '@/features/taxation/calculation'
import { validateEntry } from '@/features/accounting/ledger'
import { checkMapping, deviceRecord } from '@/features/attendance/device'
import { alerts } from '@/features/settings/alerts'
it('links a reasoned full refund and prevents settlement or a second return', () => {
  const d = seed(),
    r = d.sales[1],
    changes = refund(d, r, 'u0', 'Billing correction')
  expect(changes[0].row).toMatchObject({ original: r.id, reason: 'Billing correction' })
  d.sales.push(changes[0].row)
  expect(() => refund(d, r, 'u0')).toThrow()
  expect(() => settlement(d, r, 'u0', record())).toThrow(/reversed/)
  expect(gstSummary([r, changes[0].row], []).output).toBe(0)
})
it('reconciles fixture input tax and rejects invalid GST regions', () => {
  const d = seed(),
    p = d.purchases[0]
  expect(+p.amount).toBe(+p.qty * Number(p.price) + Number(p.tax))
  expect(() => calculate(d, { ...emptyCart(), region: 'unknown' })).toThrow()
})
it('validates accounting classifications and device serials and employee codes', () => {
  const d = seed(),
    entry = record({ credit: 'a0', debit: 'a4', amount: '100' })
  expect(() => validateEntry(d.accounts, entry, 'Expense')).not.toThrow()
  expect(() => validateEntry(d.accounts, entry, 'Income')).toThrow()
  expect(() => validateEntry(d.accounts, { ...entry, debit: 'a0' }, 'Journal')).toThrow()
  expect(() => deviceRecord([record({ serial: 'AB' })], record({ serial: 'ab' }))).toThrow()
  expect(() =>
    checkMapping([record({ device: 'a', code: '22' })], record({ device: 'a', code: '22' })),
  ).toThrow()
})
it('records actor and revision, protects audit and limits role escalation and payment reads', () => {
  const d = seed()
  const add = (resource: 'categories' | 'audit' | 'employees', row = record({ name: 'new' })) =>
    commit(d, accounts[3], { action: 'Edit', revision: d.revision, changes: [change(resource, row)] })
  expect(add('categories').ok).toBe(true)
  expect(d.audit[0]).toMatchObject({ actorId: 'u3', revision: '1' })
  expect(add('audit').status).toBe(403)
  expect(add('employees', record({ name: 'Test', role: 'Super Admin' })).status).toBe(403)
  expect(visible(d, accounts[6]).payments.every((p) => !p.supplier)).toBe(true)
  expect(visible(d, accounts[5]).payments.every((p) => !!p.supplier)).toBe(true)
})
it('lists all scoped notifications and honors opt out', () => {
  const d = seed()
  expect(alerts(d, '')).toHaveLength(12)
  expect(alerts(d, 'w1').every((r) => r.location === 'w1')).toBe(true)
  d.settings[0].alerts = 'Off'
  expect(alerts(d, '')).toEqual([])
})
