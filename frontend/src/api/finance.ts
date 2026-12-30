import { z } from 'zod'
import { foundation } from './client'
import { record, type Row } from '@/types/domain'

export const resources = {
  Accounts: 'accounting/accounts',
  Periods: 'accounting/periods',
  'Journal drafts': 'accounting/journal-drafts',
  'Financial audit': 'accounting/audit',
  'Document drafts': 'billing/drafts',
  'Print settings': 'billing/settings',
  'Number series': 'billing/series',
} as const
export type Section = keyof typeof resources
export const kinds = [
  'quotation',
  'proforma',
  'invoice',
  'credit_note',
  'debit_note',
  'receipt',
  'challan',
]
const raw = z
  .object({
    id: z.uuid(),
    version: z.number().optional(),
    lines: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .catchall(z.union([z.number(), z.boolean(), z.string(), z.null()]))
const envelope = z.object({ results: z.array(raw), count: z.number(), next: z.string().nullable() })

export async function financePage(
  path: string,
  params: Record<string, string | number>,
  signal: AbortSignal,
) {
  const response = await foundation.get(path + '/', { params, signal })
  const { results, count, next } = envelope.parse(response.data)
  return {
    count,
    next,
    items: results.map(({ lines, ...row }) => ({
      row: record(
        Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v == null ? '' : String(v)])),
        row.id,
      ),
      lines: lines ?? [],
    })),
  }
}

export type FinanceItem = Awaited<ReturnType<typeof financePage>>['items'][number]

export async function choices(path: string, signal: AbortSignal) {
  const items: Row[] = []
  for (let page = 1; ; page++) {
    const result = await financePage(path, { page, page_size: 100 }, signal)
    for (const { row } of result.items) {
      items.push({
        ...row,
        name: row.starts
          ? row.starts + ' – ' + row.ends
          : row.code
            ? row.code + ' · ' + row.name
            : row.name,
      })
    }
    if (!result.next) return items
  }
}

export function asPaise(value: string) {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value))
    throw Error('Enter non-negative rupees with up to two decimal places.')
  const [whole, fraction = ''] = value.split('.')
  const amount = BigInt(whole + fraction.padEnd(2, '0'))
  if (amount > 9007199254740991n) throw Error('Amount exceeds the supported range.')
  return String(amount)
}
export function rupees(paise: string) {
  const [integer, fraction = ''] = paise.split('.')
  if (!/^\d+$/.test(integer) || /[^0]/.test(fraction)) throw Error('Invalid paise amount.')
  const padded = integer.padStart(3, '0')
  return padded.slice(0, -2) + '.' + padded.slice(-2)
}
