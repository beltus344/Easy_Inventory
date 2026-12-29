import type { Module } from '@/constants/access'
import { today } from '@/utils/format'
export const owners = {
  products: 'products',
  categories: 'categories',
  stock: 'inventory',
  movements: 'inventory',
  transfers: 'inventory',
  warehouses: 'warehouses',
  branches: 'branches',
  suppliers: 'suppliers',
  customers: 'customers',
  purchases: 'purchases',
  payments: 'billing',
  sales: 'billing',
  shifts: 'pos',
  accounts: 'accounting',
  entries: 'accounting',
  employees: 'employees',
  devices: 'attendance',
  attendance: 'attendance',
  settings: 'settings',
  audit: 'settings',
} satisfies Record<string, Module>
export type Resource = keyof typeof owners
export const resources = Object.keys(owners) as Resource[]
export type Row = { id: string; name: string; date: string; [key: string]: string }
export type Data = Record<Resource, Row[]> & { revision: number }
export type Change = { resource: Resource; row: Row; remove?: boolean }
export type Batch = { changes: Change[]; revision: number; action: string }
export function record(values: Record<string, string> = {}, id = crypto.randomUUID() as string): Row {
  return { id, date: today(), name: '', ...values }
}
export const change = (resource: Resource, row: Row, remove = false): Change => ({
  resource,
  row,
  remove,
})
export function blank(): Data {
  return Object.assign(
    Object.fromEntries(resources.map((r) => [r, []])) as unknown as Record<Resource, Row[]>,
    { revision: 0 },
  )
}
export const total = (rows: Row[], key = 'amount') => rows.reduce((s, r) => s + Number(r[key] || 0), 0)
export const named = (rows: Row[], id: string) => rows.find((x) => x.id === id)?.name || '—'
export const scoped = (rows: Row[], location: string) =>
  rows.filter((r) => !location || r.location === location)
export const isSale = (r: Row) =>
  ['GST invoice', 'Normal invoice', 'Sales receipt', 'Credit note', 'Debit note', 'Refund'].includes(
    r.kind,
  )
export const locations = (d: Data) => [...d.branches, ...d.warehouses]
export const stockKey = (location: string, product: string) => location + ':' + product
export const units = (d: Data, location: string, product: string) =>
  total(
    scoped(d.stock, location).filter((r) => r.product === product),
    'qty',
  )
export function paid(d: Data, r: Row) {
  return total(d.payments.filter((p) => p.document === r.id))
}
export function outstanding(d: Data, r: Row) {
  return Number(r.amount) - paid(d, r)
}
