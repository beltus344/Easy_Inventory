import { expect, it } from 'vitest'
import { eligibleParents } from '@/features/categories/hierarchy'
import { record, change } from '@/types/domain'
import { seed } from '@/mocks/fixtures/workspace'
import { accounts } from '@/mocks/fixtures/users'
import { commit } from '@/mocks/handlers/data'

it('uses parent links for nested and legacy categories and skips broken chains', () => {
  const rows = [
    record({ parent: 'child', kind: 'Subcategory' }, 'leaf'),
    record({ parent: 'root', kind: 'Subcategory' }, 'child'),
    record({ name: 'Legacy category' }, 'root'),
    record({ parent: 'missing' }, 'orphan'),
    record({ parent: 'b' }, 'a'),
    record({ parent: 'a' }, 'b'),
  ]
  expect(eligibleParents(rows)).toEqual(new Set(['root', 'child', 'leaf']))
  expect(eligibleParents(rows, 'child')).toEqual(new Set(['root']))
  expect(eligibleParents(rows, 'root')).toEqual(new Set())
})

it('rejects circular or missing parents without changing the saved categories', () => {
  const d = seed()
  const reparent = (id: string, parent: string) =>
    commit(d, accounts[0], {
      action: 'Edit category',
      revision: d.revision,
      changes: [
        change('categories', { ...d.categories.find((r) => r.id === id)!, kind: 'Subcategory', parent }),
      ],
    })
  expect(reparent('c0', 'c4').ok).toBe(true)
  expect(reparent('c1', 'c0').ok).toBe(true)
  const before = structuredClone(d)
  for (const parent of ['c4', 'c0', 'c1', 'unknown']) {
    expect(reparent('c4', parent).status).toBe(400)
  }
  expect(d).toEqual(before)
})
