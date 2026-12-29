import { named } from '@/types/domain'
import { type Col } from '@/components/tables/Table'
import { Directory } from '@/components/shared/Directory'
import { nameField, field, pick } from '@/components/forms/Editor'
import { useData } from '@/hooks/useData'
import { Table } from '@/components/tables/Table'
import { valuation } from '../inventory/valuation'
import { amount } from '@/components/tables/Table'
export default function Branches({ warehouse = false }: { warehouse?: boolean }) {
  const d = useData()
  return (
    <Directory
      title={warehouse ? 'Warehouses' : 'Branches'}
      singular={warehouse ? 'warehouse' : 'branch'}
      resource={warehouse ? 'warehouses' : 'branches'}
      editValues={(r) =>
        warehouse && !r.state
          ? { ...r, state: d.branches.find((b) => b.id === r.branch)?.state || '' }
          : r
      }
      fields={[
        nameField,
        ...(warehouse ? [pick('branch', 'Branch', d.branches)] : []),
        field('city', 'City'),
        field('state', 'State'),
        field('address', 'Address', undefined, true),
        field('gstin', 'GSTIN', 'gstin', true),
      ]}
      cols={[
        ['name', 'Name'],
        ...(warehouse ? [['branch', 'Branch', (r) => named(d.branches, r.branch)] as Col] : []),
        ['city', 'City'],
        ['state', 'State'],
        ['address', 'Address'],
      ]}
      details={(r) => (
        <Table
          title="Location stock"
          rows={valuation(d, r.id)}
          cols={[['name', 'Product'], ['sku', 'SKU'], ['qty', 'Stock'], amount('amount', 'Value')]}
        />
      )}
    />
  )
}
