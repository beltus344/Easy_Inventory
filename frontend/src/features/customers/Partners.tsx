import { Directory } from '@/components/shared/Directory'
import { nameField, field, pick } from '@/components/forms/Editor'
import { amount } from '@/components/tables/Table'
import { useData } from '@/hooks/useData'
import { useUser } from '@/stores/session'
import { can } from '@/constants/access'
import { partnerBalances, Ledger } from '../payments/Ledger'
export const contactFields = [
  nameField,
  field('phone', 'Phone', 'tel'),
  field('email', 'Email', 'email', true),
  field('address', 'Address', undefined, true),
  field('gstin', 'GSTIN', 'gstin', true),
]
export default function Partners({ supplier = false }: { supplier?: boolean }) {
  const d = useData(),
    resource = supplier ? 'suppliers' : 'customers',
    write = can(useUser(), supplier ? 'write:suppliers' : 'write:customers')
  const balances = partnerBalances(d, supplier)
  return (
    <Directory
      resource={resource}
      title={supplier ? 'Suppliers' : 'Customers'}
      singular={supplier ? 'supplier' : 'customer'}
      fields={[
        ...contactFields,
        ...(supplier
          ? []
          : [
              { ...pick('pricing', 'Pricing', ['Retail', 'Wholesale']), initial: 'Retail' },
              { ...field('discount', 'Additional discount (%)', 'number', true), max: 100 },
            ]),
      ]}
      rows={d[resource].map((r) => ({ ...r, due: String(balances.get(r.id) || 0) }))}
      cols={[
        ['name', 'Name'],
        ['phone', 'Phone'],
        ['email', 'Email'],
        ['gstin', 'GSTIN'],
        amount('due', 'Outstanding'),
      ]}
      details={(r) => <Ledger id={r.id} supplier={supplier} write={write} />}
    />
  )
}
