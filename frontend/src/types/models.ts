import { z } from 'zod'
import type { Role } from '@/constants/access'
import type { QueueItem } from '@/offline/types'
import type { Row, Data } from './domain'
import type { snapshotSchema } from '@/features/billing/snapshot'
export type { User, Permission, Role } from '@/constants/access'

// Keep storage scalars as strings at the workspace boundary. Parse on use.
const text = z.string(),
  id = text.min(1),
  integer = text.regex(/^-?\d+$/).refine((v) => Number.isSafeInteger(+v))
const unsigned = integer.refine((v) => +v >= 0)
export const rowSchema = z.object({ id, name: text, date: z.iso.date() }).catchall(text)
export const productSchema = rowSchema.extend({
  sku: id,
  price: unsigned,
  cost: unsigned,
  gst: id,
  status: z.enum(['Active', 'Archived']),
  barcode: text.optional(),
  otherCodes: text.optional(),
  unit: text.optional(),
  wholesale: z.union([unsigned, z.literal('')]).optional(),
  mrp: z.union([unsigned, z.literal('')]).optional(),
  parent: text.optional(),
  variant: text.optional(),
  batch: text.optional(),
  expiry: text.optional(),
  serial: text.optional(),
})
export const stockSchema = rowSchema.extend({ location: id, product: id, qty: unsigned })
export const saleSchema = rowSchema.extend({
  kind: id,
  location: id,
  lines: id,
  amount: integer,
  tax: integer,
  cost: integer,
  customer: text.optional(),
  snapshot: text.optional(),
})
export const paymentSchema = rowSchema.extend({
  document: id,
  amount: integer,
  method: id,
  location: id,
})
export type Product = z.infer<typeof productSchema>
export type ProductVariant = Product & { parent: string; variant: string }
export type InventoryBalance = z.infer<typeof stockSchema>
export type StockMovement = InventoryBalance & { delta: string; ref: string; at: string; note: string }
export type SaleRecord = z.infer<typeof saleSchema>
export type Invoice = SaleRecord & { kind: 'GST invoice' | 'Normal invoice'; snapshot: string }
export type IssueSnapshot = z.infer<typeof snapshotSchema>
export type Payment = z.infer<typeof paymentSchema>
export type SaleReturn = SaleRecord & { kind: 'Refund'; original: string; reason: string }
export type BusinessConfiguration = Row & {
  state: string
  taxMode: 'Inclusive' | 'Exclusive'
  prefix: string
  thermal: '58mm' | '80mm'
  paper: 'A4' | 'A5'
}
export type Installation = BusinessConfiguration & {
  setup: 'Complete'
  legalName: string
  initialBranch: string
  initialWarehouse: string
  initialTerminal: string
  ownerEmail: string
  currency: 'INR'
  zone: 'Asia/Kolkata'
}
export type Branch = Row & { city: string; state: string }
export type Warehouse = Row & { branch: string; city: string }
export type Supplier = Row & { phone: string }
export type Customer = Supplier & { pricing: 'Retail' | 'Wholesale' }
export type Purchase = Row & {
  kind: 'Purchase order' | 'Purchase invoice'
  status: 'Ordered' | 'Received' | 'Complete'
  product: string
  location: string
  supplier: string
  price: string
  qty: string
  amount: string
  tax: string
}
export type PurchaseReturn = Row & {
  kind: 'Purchase return'
  status: 'Received'
  original: string
  product: string
  location: string
  supplier: string
  qty: string
  amount: string
  tax: string
}
export type Shift = Row & {
  operator: string
  location: string
  opening: string
  status: 'Open' | 'Closed'
}
export type Account = Row & { kind: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense' }
export type LedgerEntry = Row & { debit: string; credit: string; location: string; amount: string }
export type Employee = Row & { role: Role; email: string; status: 'Active' | 'On leave' | 'Inactive' }
export type Attendance = Row & {
  employee: string
  location: string
  source: string
  start: string
  status: string
}
export type HardwareDevice = Row & { serial: string; location: string; status: string }
export type SynchronizationTransaction = Omit<QueueItem, 'sale' | 'payments'> & {
  sale: SaleRecord
  payments: Payment[]
}

export const schemas = {
  products: productSchema,
  stock: stockSchema,
  sales: saleSchema,
  payments: paymentSchema,
}
export function validateRecords(d: Data) {
  for (const key of Object.keys(schemas) as (keyof typeof schemas)[]) {
    const ids = new Set<string>()
    for (const r of d[key]) {
      if (ids.has(r.id) || !schemas[key].safeParse(r).success)
        throw Error('Invalid or duplicate ' + key + ' record. No changes applied.')
      ids.add(r.id)
    }
  }
}
