import { readSnapshot } from '@/features/billing/snapshot'
import { db } from '../database'
import { terminalId } from '../identity'
import type { QueueItem } from '../types'
import type { Row, Data } from '@/types/domain'
import type { Sale } from '@/features/sales/transactions'
import { isAxiosError } from 'axios'

function same(a: Row, b?: Row) {
  return (
    !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k])
  )
}
export function matches(order: Sale, d: Data) {
  // Later collections have their own timestamp and are not part of the checkout.
  const tenders = d.payments.filter((p) => p.document === order.sale.id && !p.at)
  const frozen = readSnapshot(order.sale)?.payments
  if (
    frozen &&
    (frozen.length !== tenders.length ||
      frozen.some(
        (p) =>
          !tenders.some(
            (t) => t.id === p.id && t.method === p.method && t.date === p.date && t.amount === p.amount,
          ),
      ))
  )
    return false
  return (
    order.payments.length === tenders.length &&
    same(
      order.sale,
      d.sales.find((s) => s.id === order.sale.id),
    ) &&
    order.payments.every((p) =>
      same(
        p,
        tenders.find((t) => t.id === p.id),
      ),
    ) &&
    new Set(order.payments.map((p) => p.id)).size === order.payments.length
  )
}
export function failureStatus(e: unknown): QueueItem['status'] {
  const status = isAxiosError(e) ? e.response?.status : undefined
  if (status === 409) return 'conflict'
  if (status && status >= 400 && status < 500 && ![408, 429].includes(status)) return 'review'
  return 'failed'
}
// A token, checked again at completion, fences a stale tab after the lease expires.
export function claim(id: string, operator: string, installation: string, manual: boolean) {
  return db.transaction('rw', db.syncQueue, async () => {
    const item = await db.syncQueue.get(id),
      now = Date.now()
    if (
      !item ||
      item.operator !== operator ||
      item.installation !== installation ||
      item.terminal !== terminalId()
    )
      return
    if (item.status === 'syncing' && (item.until || 0) > now) return
    if (!manual && (item.status === 'conflict' || item.status === 'review' || item.next > now)) return
    const leased: QueueItem = {
      ...item,
      attempts: item.attempts + 1,
      status: 'syncing',
      lease: crypto.randomUUID(),
      until: now + 45000,
    }
    await db.syncQueue.put(leased)
    return leased
  })
}
export function complete(item: QueueItem, result: string, failure?: QueueItem['status']) {
  return db.transaction('rw', db.syncQueue, db.syncLogs, async () => {
    const active = await db.syncQueue.get(item.id)
    if (!active || active.lease !== item.lease) return false
    if (failure)
      await db.syncQueue.update(item.id, {
        status: failure,
        lease: '',
        until: 0,
        error: result,
        next: Date.now() + Math.min(300000, 2000 * 2 ** item.attempts),
      })
    else await db.syncQueue.delete(item.id)
    await db.syncLogs.put({
      id: failure ? crypto.randomUUID() : 'ack:' + item.id,
      date: new Date().toISOString(),
      operator: item.operator,
      installation: item.installation,
      terminal: item.terminal,
      transaction: item.id,
      ack: !failure,
      message: item.sale.name + ' · ' + result,
    })
    return true
  })
}
