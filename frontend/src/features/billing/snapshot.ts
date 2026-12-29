import { z } from 'zod'
import { locations, type Data, type Row } from '@/types/domain'
import type { Sale } from '../sales/transactions'

export const snapshotSchema = z.strictObject({
  version: z.literal(1),
  currency: z.literal('INR'),
  business: z.strictObject({
    name: z.string(),
    legalName: z.string(),
    address: z.string(),
    state: z.string(),
    gstin: z.string(),
    image: z.union([
      z.literal(''),
      z
        .string()
        .max(666700)
        .regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/),
    ]),
    footer: z.string(),
    thermal: z.enum(['58mm', '80mm']),
    paper: z.enum(['A4', 'A5']),
    prefix: z.string(),
  }),
  site: z.strictObject({
    id: z.string(),
    name: z.string(),
    address: z.string(),
    city: z.string(),
    state: z.string(),
    gstin: z.string(),
    branch: z.string(),
  }),
  customer: z.strictObject({ id: z.string(), name: z.string(), address: z.string(), gstin: z.string() }),
  payments: z.array(
    z.strictObject({ id: z.string(), method: z.string(), amount: z.string(), date: z.string() }),
  ),
})
// The sale row itself holds immutable reference, UUID, issue time, tax, totals and serialized lines.
export function issue(d: Data, sale: Row, payments: Row[]): Sale {
  const b = d.settings[0],
    site = locations(d).find((s) => s.id === sale.location)
  const customer = d.customers.find((c) => c.id === sale.customer)
  if (!b || !site || (sale.customer && !customer))
    throw Error('Check business, selling site and customer before issuing.')
  const snapshot = snapshotSchema.parse({
    version: 1,
    currency: sale.currency,
    business: {
      name: b.name,
      legalName: b.legalName || '',
      address: b.address || '',
      state: b.state || '',
      gstin: b.gstin || '',
      image: b.image || '',
      footer: b.footer || '',
      thermal: b.thermal || '80mm',
      paper: b.paper || 'A4',
      prefix: b.prefix || 'INV',
    },
    site: {
      id: site.id,
      name: site.name,
      address: site.address || '',
      city: site.city || '',
      state: site.state || '',
      gstin: site.gstin || '',
      branch: d.branches.find((r) => r.id === site.branch)?.name || '',
    },
    customer: {
      id: customer?.id || '',
      name: customer?.name || 'Walk-in customer',
      address: customer?.address || '',
      gstin: customer?.gstin || '',
    },
    payments: payments.map(({ id, method, amount, date }) => ({ id, method, amount, date })),
  })
  return { sale: { ...sale, snapshot: JSON.stringify(snapshot) }, payments }
}
export function readSnapshot(sale: Row) {
  if (!sale.snapshot) return undefined
  return snapshotSchema.parse(JSON.parse(sale.snapshot))
}
