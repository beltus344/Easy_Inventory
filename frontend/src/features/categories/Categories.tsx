import { Directory } from '@/components/shared/Directory'
import { nameField, pick } from '@/components/forms/Editor'
import { useData } from '@/hooks/useData'
import { named } from '@/types/domain'
import { eligibleParents } from './hierarchy'
export default function Categories() {
  const d = useData()
  return (
    <Directory
      title="Categories"
      singular="category"
      resource="categories"
      revealSaved
      fields={[
        nameField,
        {
          ...pick('kind', 'Type', ['Category', 'Subcategory']),
          initial: 'Category',
          onSelect: (kind, set) => {
            if (kind === 'Category') set('parent', '')
          },
        },
        {
          ...pick('parent', 'Parent category', d.categories),
          allowedOptions: (id) => eligibleParents(d.categories, id),
          emptyLabel: 'No parent',
          requiredWhen: { key: 'kind', value: 'Subcategory' },
          onSelect: (parent, set) => set('kind', parent ? 'Subcategory' : 'Category'),
          excludeSelf: true,
        },
      ]}
      prepare={(r) => {
        if (r.kind === 'Category') return { ...r, parent: '' }
        if (!eligibleParents(d.categories, r.id).has(r.parent))
          throw Error('Choose a valid parent outside this category’s own branch.')
        return r
      }}
      cols={[
        ['name', 'Name'],
        ['kind', 'Type'],
        ['parent', 'Parent', (r) => named(d.categories, r.parent)],
      ]}
    />
  )
}
