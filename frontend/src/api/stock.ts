import { z } from 'zod'
import { foundation } from './client'
import { record, type Row } from '@/types/domain'

export const paths = {
  Balances: 'inventory/balances',
  Movements: 'inventory/movements',
  Counts: 'inventory/counts',
  Reconciliation: 'inventory/reconciliation',
  Transfers: 'inventory/transfers',
  Orders: 'purchases',
  Receipts: 'purchases/receipts',
  Returns: 'purchases/returns',
  Matches: 'purchases/matches',
}
export type Section = keyof typeof paths
export type Operation =
  | 'Opening stock'
  | 'Stock in'
  | 'Adjust'
  | 'Disposition'
  | 'Count'
  | 'Transfer'
  | 'New order'
  | 'Receive'
  | 'Approve'
  | 'Dispatch'
  | 'Cancel request'
  | 'Reconcile'
  | 'Return goods'
  | 'Match invoice'
  | 'Report discrepancy'
  | 'Details'
export type Draft = { action: Operation; item?: StockItem }

const fixed = z.string().regex(/^-?\d+(\.\d{1,6})?$/)
const location = z.object({ id: z.uuid(), branch: z.uuid(), name: z.string(), code: z.string() })
export type Site = z.infer<typeof location>
const flat = z
  .object({ id: z.uuid() })
  .catchall(z.union([z.string(), z.number(), z.boolean(), z.null()]))
const balance = flat.extend({
  quantity: fixed,
  sku: z.uuid(),
  site: z.uuid(),
  version: z.int().positive(),
  eligible: z.boolean(),
})
const line = flat.extend({
  code: z.string(),
  ordered: fixed.optional(),
  received: fixed.optional(),
  quantity: fixed.optional(),
})
const review = z.object({
  id: z.uuid(),
  version: z.int().positive(),
  state: z.string(),
  requester: z.uuid(),
})
const schemas = {
  Balances: balance,
  Reconciliation: balance.extend({
    ledger: fixed,
    latest: fixed,
    transit: fixed,
    legs: z.int(),
    discrepancy: z.boolean(),
  }),
  Returns: review
    .extend({ lines: z.array(line), reference: z.string() })
    .catchall(z.string().nullable()),
  Matches: flat.extend({
    lines: z.array(line.extend({ invoiced: fixed, issues: z.string() })),
    draft_version: z.int(),
    state: z.string(),
  }),
  Movements: flat.extend({ delta: fixed, after: fixed }),
  Counts: review
    .extend({
      balance,
      lines: z.array(
        z.object({
          id: z.uuid(),
          balance,
          expected: fixed,
          observed: fixed,
          variance: fixed,
          note: z.string(),
        }),
      ),
      expected_version: z.int().positive(),
      expected: fixed,
      observed: fixed,
    })
    .catchall(z.string().nullable()),
  Transfers: review
    .extend({
      lines: z.array(
        z.object({
          id: z.uuid(),
          source: balance,
          requested: fixed,
          approved: fixed.nullable(),
          entered: fixed.nullable(),
          enteredUnit: z.string(),
          dispatched: fixed,
          received: fixed,
          in_transit: fixed,
          discrepancies: z.array(
            flat.extend({ quantity: fixed, kind: z.string(), reason: z.string(), actor: z.string() }),
          ),
        }),
      ),
      source: balance,
      expected_version: z.int().positive(),
      destination: z.uuid(),
      requested: fixed,
      received: fixed,
      in_transit: fixed,
    })
    .catchall(z.string().nullable()),
  Orders: review.extend({ lines: z.array(line), reference: z.string() }).catchall(z.string().nullable()),
  Receipts: z
    .object({ id: z.uuid(), reference: z.string(), lines: z.array(line) })
    .catchall(z.string().nullable()),
}

export function quantityText(value: string) {
  return value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
}
export function quantityInput(value: string) {
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(value))
    throw Error('Use a non-negative quantity with up to six decimal places.')
  return value
}
function row(item: Record<string, unknown>) {
  return record(
    Object.fromEntries(
      Object.entries(item).map(([key, value]) => [key, value == null ? '' : String(value)]),
    ),
    String(item.id),
  )
}
function lineRow(item: Record<string, unknown>) {
  const { balance, source, discrepancies, ...fields } = item
  const details = typeof balance === 'object' ? balance : typeof source === 'object' ? source : null
  const issues = Array.isArray(discrepancies)
    ? discrepancies
        .map((d) => [d.kind, quantityText(d.quantity), d.reason, d.actor].join(' · '))
        .join(' / ')
    : ''
  return row({ ...details, ...fields, discrepancies: issues })
}
export type StockItem = { row: Row; lines: Row[] }
export async function stockPage(
  tab: Section,
  params: Record<string, string | number>,
  signal: AbortSignal,
) {
  const response = await foundation.get(paths[tab] + '/', { params, signal })
  const page = z
    .object({ results: z.array(schemas[tab]), next: z.string().nullable(), count: z.int() })
    .parse(response.data)
  const items: StockItem[] = page.results.map((item) => {
    const { lines, balance, source, ...fields } = item as Record<string, unknown>
    const details = typeof balance === 'object' ? balance : typeof source === 'object' ? source : null
    return { row: row({ ...details, ...fields }), lines: Array.isArray(lines) ? lines.map(lineRow) : [] }
  })
  return { items, count: page.count, next: !!page.next }
}
export async function assignedSites(signal: AbortSignal) {
  const rows: Site[] = []
  for (let page = 1; ; page++) {
    const response = await foundation.get('inventory/sites/', {
      params: { page, page_size: 100 },
      signal,
    })
    const data = z
      .object({ results: z.array(location), next: z.string().nullable() })
      .parse(response.data)
    rows.push(...data.results)
    if (!data.next) return rows
  }
}
