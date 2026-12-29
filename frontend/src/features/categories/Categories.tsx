import { Directory } from '@/components/shared/Directory'
import { nameField, pick } from '@/components/forms/Editor'
import { useData } from '@/hooks/useData'
import { named } from '@/types/domain'
export default function Categories() {
  const d = useData()
  return (
    <Directory
      title="Categories"
      singular="category"
      resource="categories"
      fields={[
        nameField,
        pick('kind', 'Type', ['Category', 'Subcategory']),
        pick(
          'parent',
          'Parent category',
          d.categories.filter((r) => r.kind === 'Category'),
          true,
        ),
      ]}
      prepare={(r) => {
        if (r.kind === 'Subcategory' && (!r.parent || r.id === r.parent))
          throw Error('Choose a parent category.')
        return { ...r, parent: r.kind === 'Category' ? '' : r.parent }
      }}
      cols={[
        ['name', 'Name'],
        ['kind', 'Type'],
        ['parent', 'Parent', (r) => named(d.categories, r.parent)],
      ]}
    />
  )
}
