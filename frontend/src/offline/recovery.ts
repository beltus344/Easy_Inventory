import { z } from 'zod'
import { type Data, type Row, total } from '@/types/domain'
import { readSnapshot } from '@/features/billing/snapshot'
import { documents, postsStock } from '@/features/sales/transactions'
import { sellingSite } from '@/features/pos/scanner'
import { db } from './database'
import { terminalId } from './identity'
import { installationId, localItems, ownership } from './ownership'
import { project } from './repositories/sales'
import { matches } from './sync/dispatch'
import type { QueueItem } from './types'

import { taxFor } from '@/features/taxation/precision'
const text = z.string(),
  uuid = z.uuid(),
  money = text.regex(/^-?\d+$/).refine((v) => Number.isSafeInteger(+v))
const common = {
  id: uuid,
  date: z.iso.date(),
  name: text,
  operator: text,
  location: text,
  customer: text,
  shift: text,
  terminal: text.optional(),
  currency: z.literal('INR').optional(),
  channel: z.enum(['Drawer', 'Outside drawer']).optional(),
  amount: money,
}
const sale = z.strictObject({
  ...common,
  kind: z.enum(documents),
  lines: text,
  taxMode: z.enum(['Inclusive', 'Exclusive']),
  region: z.enum(['Local', 'Interstate']),
  tax: money,
  cost: money,
  discount: money,
  at: z.iso.datetime(),
  sequence: text.regex(/^\d+$/),
  snapshot: text.optional(),
})
const payment = z.strictObject({ ...common, document: uuid, method: z.enum(['Cash', 'UPI', 'Card']) })
const line = z.strictObject({
  product: text,
  qty: z.int().positive(),
  name: text,
  price: z.int().nonnegative(),
  override: z.int().nonnegative().optional(),
  hsn: text,
  gst: z.number().min(0).max(100),
  tax: z.int().nonnegative(),
  amount: z.int().nonnegative(),
  discount: z.int().nonnegative().optional(),
  sku: text.optional(),
  unit: text.optional(),
  lineDiscount: text.optional(),
})
const envelope = z.strictObject({
  version: z.literal(1),
  installation: text,
  operator: text,
  terminal: text,
  created: z.iso.datetime(),
  items: z
    .array(
      z.strictObject({
        id: uuid,
        sale,
        payments: z.array(payment).max(2),
        branch: text,
        warehouse: text,
        created: z.int().positive(),
        attempts: z.int().nonnegative(),
        status: z.enum(['pending', 'syncing', 'conflict', 'failed', 'review']),
      }),
    )
    .max(5000),
})
export async function exportPending(d: Data, operator: string) {
  const installation = installationId(d),
    items = localItems(await db.syncQueue.where('operator').equals(operator).toArray(), installation)
  const raw = {
    version: 1,
    operator,
    terminal: terminalId(),
    installation,
    created: new Date().toISOString(),
    items: items.map(({ id, sale, payments, created, attempts, status, branch, warehouse }) => ({
      id,
      sale,
      payments,
      created,
      attempts,
      status,
      branch,
      warehouse,
    })),
  }
  validateRecovery(raw, d, operator)
  return raw
}
export function validateRecovery(value: unknown, d: Data, operator: string): QueueItem[] {
  const parsed = envelope.safeParse(value)
  if (!parsed.success) throw Error('Invalid recovery file. Check the format, version and fields.')
  const f = parsed.data
  if (f.terminal !== terminalId() || f.installation !== installationId(d) || f.operator !== operator)
    throw Error('Use the original operator, business and terminal.')
  const seen = new Set<string>()
  return f.items.map((item) => {
    const s: Row = item.sale,
      payments: Row[] = item.payments,
      scope = ownership(d, s)
    const lines = z.array(line).min(1).parse(JSON.parse(s.lines))
    const snapshot = readSnapshot(s)
    const sign = s.kind === 'Credit note' ? -1 : 1
    const badPayment = payments.some(
      (p) =>
        p.document !== s.id ||
        p.operator !== operator ||
        p.location !== s.location ||
        p.shift !== s.shift ||
        p.customer !== s.customer ||
        p.terminal !== s.terminal ||
        p.currency !== s.currency ||
        p.channel !== s.channel ||
        p.name !== s.name ||
        +p.amount < 0,
    )
    const badSnapshot =
      snapshot &&
      (snapshot.currency !== s.currency ||
        !s.terminal ||
        s.channel !== (s.shift ? 'Drawer' : 'Outside drawer') ||
        snapshot.site.id !== s.location ||
        snapshot.customer.id !== s.customer ||
        snapshot.payments.length !== payments.length ||
        snapshot.payments.some(
          (p, i) =>
            p.id !== payments[i].id ||
            p.date !== payments[i].date ||
            p.method !== payments[i].method ||
            p.amount !== payments[i].amount,
        ))
    const inclusive = s.taxMode === 'Inclusive'
    const invalidLine = lines.some((l) => {
      const gross = l.qty * l.price
      const net = gross - (l.discount ?? 0)
      const tax = taxFor(net, l.gst, inclusive)
      return (
        !Number.isSafeInteger(gross) ||
        (l.override !== undefined && l.price !== l.override) ||
        (snapshot &&
          (l.discount === undefined ||
            net < 0 ||
            l.tax !== tax ||
            l.amount !== net + (inclusive ? 0 : tax)))
      )
    })
    if (
      invalidLine ||
      +s.cost < 0 ||
      +s.discount < 0 ||
      (snapshot && lines.reduce((n, l) => n + (l.discount ?? 0), 0) !== Number(s.discount)) ||
      (payments.length && !postsStock(s)) ||
      (postsStock(s) && !payments.length && !s.customer) ||
      item.id !== s.id ||
      s.operator !== operator ||
      scope.terminal !== f.terminal ||
      !sellingSite(d, s.location) ||
      item.branch !== scope.branch ||
      item.warehouse !== scope.warehouse ||
      badPayment ||
      badSnapshot ||
      lines.some((l) => !d.products.some((p) => p.id === l.product)) ||
      new Set(lines.map((l) => l.product)).size !== lines.length ||
      lines.reduce((n, l) => n + l.amount, 0) * sign !== Number(s.amount) ||
      lines.reduce((n, l) => n + l.tax, 0) * sign !== Number(s.tax) ||
      (payments.length && total(payments) !== Number(s.amount)) ||
      !Number.isSafeInteger(+s.sequence)
    )
      throw Error('Inconsistent recovery transaction. Review its site, owner, lines and tenders.')
    for (const r of [s, ...payments]) {
      if (seen.has(r.id)) throw Error('Duplicate ID in recovery file.')
      seen.add(r.id)
    }
    return {
      ...scope,
      id: s.id,
      sale: s,
      payments,
      attempts: item.attempts,
      created: item.created,
      status: 'review',
      next: 0,
      error: 'Recovered from ' + item.status + '. Verify the original transaction before retry.',
    }
  })
}
export async function restorePending(raw: unknown, d: Data, operator: string) {
  const rows = validateRecovery(raw, d, operator)
  return db.transaction(
    'rw',
    [db.sales, db.payments, db.syncQueue, db.syncLogs, db.invoiceSequences, db.stockBalances],
    async () => {
      let added = 0
      for (const item of rows) {
        const prior = await db.syncQueue.get(item.id),
          saved = await db.sales.get(item.id)
        if (prior && !matches(item, { ...d, sales: [prior.sale], payments: prior.payments }))
          throw Error('Conflicting queued UUID.')
        if (prior || (await db.syncLogs.get('ack:' + item.id))) continue
        if (d.sales.some((s) => s.id === item.id)) {
          if (!matches(item, d)) throw Error('Conflicting workspace UUID.')
          continue
        }
        if (
          saved &&
          !matches(item, {
            ...d,
            sales: [saved],
            payments: await db.payments.where('document').equals(item.id).toArray(),
          })
        )
          throw Error('Conflicting local UUID.')
        if (!saved) {
          await db.sales.add(item.sale)
          await db.payments.bulkAdd(item.payments)
        }
        const seq = await db.invoiceSequences.get(item.location)
        if ((seq?.value || 0) < Number(item.sale.sequence))
          await db.invoiceSequences.put({ id: item.location, value: Number(item.sale.sequence) })
        await db.syncQueue.add(item)
        added++
      }
      if (added) {
        const projected = project(d, await db.syncQueue.toArray())
        await db.stockBalances.bulkPut(projected.stock)
      }
      return added
    },
  )
}
