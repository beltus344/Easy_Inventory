import { it, expect } from 'vitest'
import { can, modules, type Permission } from '@/constants/access'
import { seed } from '@/mocks/fixtures/workspace'
import { accounts } from '@/mocks/fixtures/users'
import { commit, visible } from '@/mocks/handlers/data'
import { change, record } from '@/types/domain'
const all = modules.filter((m) => m !== 'me').join(' ')
const stock = 'products categories inventory warehouses branches'
const buy = 'purchases suppliers'
const sell = 'customers billing sales'
const rw = [
  all,
  all,
  all,
  stock + ' ' + buy + ' ' + sell + ' pos employees attendance',
  buy + ' ' + sell + ' accounting',
  stock + ' ' + buy,
  sell + ' pos',
  'me',
]
const reads = [
  '',
  '',
  '',
  'dashboard accounting reports',
  'dashboard reports ' + stock,
  'dashboard reports',
  'dashboard products',
  '',
]
it('checks all route, navigation and action grants for every default identity', () => {
  for (const [i, u] of accounts.entries()) {
    const allowed = new Set((rw[i] + ' ' + reads[i] + ' profile').split(' '))
    for (const m of modules) {
      expect(can(u, m), u.role + ' ' + m).toBe(allowed.has(m))
      expect(can(u, ('write:' + m) as Permission), u.role + ' write ' + m).toBe(
        rw[i].split(' ').includes(m),
      )
    }
    expect(can(u, 'override')).toBe(i < 4)
  }
})
it('restricts employee, owner setup, audit, ledger and attendance data', () => {
  const d = seed()
  d.settings[0].ownerEmail = 'test@example.invalid'
  d.audit = [record()]
  d.attendance = d.employees.map((e) => record({ employee: e.id }))
  for (const [i, u] of accounts.entries()) {
    const v = visible(d, u)
    expect(v.audit.length).toBe(i < 3 ? 1 : 0)
    expect(v.employees.length).toBe(i < 4 ? 8 : i === 7 ? 1 : 0)
    expect(v.attendance.length).toBe(i < 4 ? 8 : i === 7 ? 1 : 0)
    expect(!!v.settings[0]?.ownerEmail).toBe(i < 3)
    expect(v.accounts.length > 0).toBe(i <= 4)
    expect(v.sales.length > 0).toBe(i <= 4 || i === 6)
    if (i === 7) expect(v.attendance[0].employee).toBe(u.id)
  }
})
it('returns saved categories to category writers without exposing products or stock', async () => {
  const d = seed()
  const permissions: Permission[] = ['categories', 'write:categories']
  const editor = { ...accounts[5], permissions }
  const item = record({ name: 'Bakery', kind: 'Category' })
  for (const name of ['Bakery', 'Bread']) {
    const response = commit(d, editor, {
      revision: d.revision,
      action: 'Save category',
      changes: [change('categories', { ...item, name })],
    })
    expect(response.ok).toBe(true)
    const view = await response.json()
    expect(view.categories).toContainEqual({ ...item, name })
    expect(view.products).toEqual([])
    expect(view.stock).toEqual([])
  }
  expect(visible(d, { ...editor, permissions: [] }).categories).toEqual([])
})
it('denies standalone stock edits for cashiers and accountants, and preserves an entire failed batch', () => {
  const d = seed()
  for (const u of [accounts[4], accounts[6]])
    expect(
      commit(d, u, { revision: 0, action: 'Adjust', changes: [change('stock', d.stock[0])] }).status,
    ).toBe(403)
  const before = structuredClone(d)
  const newRow = record({ ...d.products[0], id: 'new', sku: 'NONEXISTENT', barcode: 'DEMO' })
  expect(
    commit(d, accounts[0], {
      revision: 0,
      action: 'Batch',
      changes: [change('products', newRow), change('products', { ...newRow, id: 'another' })],
    }).ok,
  ).toBe(false)
  expect(d).toEqual(before)
})
