import type { Row } from '@/types/domain'

// Walk from the top without the edited row. Its descendants and any broken
// parent chains are unreachable, so none can become the new parent.
export function eligibleParents(categories: Row[], editingId?: string) {
  const children = new Map<string, string[]>()
  for (const category of categories) {
    if (category.id === editingId) continue
    const parent = category.parent || ''
    const siblings = children.get(parent) ?? []
    siblings.push(category.id)
    children.set(parent, siblings)
  }
  const eligible = new Set(children.get(''))
  for (const id of eligible) {
    for (const child of children.get(id) ?? []) eligible.add(child)
  }
  return eligible
}
