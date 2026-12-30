import { Directory } from '@/components/shared/Directory'
import { nameField, pick, type Field } from '@/components/forms/Editor'
import { useData } from '@/hooks/useData'
import { named, type Row } from '@/types/domain'
import { eligibleParents } from './hierarchy'
export function categoryFields(categories: Row[]): Field[] {
  return [
    nameField,
    {
      ...pick('kind', 'Type', ['Category', 'Subcategory']),
      initial: 'Category',
      onSelect: (kind, set) => {
        if (kind === 'Category') set('parent', '')
      },
    },
    {
      ...pick('parent', 'Parent category', categories),
      allowedOptions: (id) => eligibleParents(categories, id),
      emptyLabel: 'No parent',
      requiredWhen: { key: 'kind', value: 'Subcategory' },
      onSelect: (parent, set) => set('kind', parent ? 'Subcategory' : 'Category'),
      excludeSelf: true,
    },
  ]
}
export default function Categories() {
  const d = useData()
  return (
    <Directory
      title="Categories"
      singular="category"
      resource="categories"
      revealSaved
      fields={categoryFields(d.categories)}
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
