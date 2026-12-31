import { workspace, announceRevision } from '@/api/contracts'
import { db } from '../database'
import { api } from '@/api/client'
import { mock } from '@/config'
import { syncPath } from '@/api/endpoints'
import { message } from '@/api/interceptors'
import type { Acknowledgment, QueueItem } from '../types'
import type { Data } from '@/types/domain'
import { cacheCatalog } from '../repositories/sales'
import { installationId, localItems } from '../ownership'
import { claim, complete, failureStatus, matches } from './dispatch'

export async function acknowledge(item: QueueItem) {
  if (!mock) throw Error('Demo transactions cannot be sent to a connected register.')
  const { data } = await api.post<Acknowledgment>(
    syncPath,
    {
      sale: item.sale,
      payments: item.payments,
      id: item.id,
      installation: item.installation,
      terminal: item.terminal,
      branch: item.branch,
      warehouse: item.warehouse,
      shift: item.shift,
    },
    { headers: { 'Idempotency-Key': item.id } },
  )
  return { ...data, workspace: workspace(data.workspace) }
}
export async function flush(
  operator: string,
  apply: (d: Data) => void,
  manual = false,
  send = acknowledge,
  installation = 'business',
  active = () => true,
  only?: string,
) {
  if ((!mock && send === acknowledge) || !navigator.onLine) return
  const items = await db.syncQueue.where('operator').equals(operator).sortBy('created')
  for (const row of localItems(items, installation)) {
    if (only && only !== row.id) continue
    if (!active()) return
    const item = await claim(row.id, operator, installation, manual)
    if (!item) continue
    try {
      if (!active()) throw Error('Session changed. Retry as the original operator.')
      const ack = await send(item)
      if (
        ack.accepted !== item.id ||
        !ack.workspace ||
        installationId(ack.workspace) !== installation ||
        !matches(item, ack.workspace)
      )
        throw Error('Missing or mismatched acknowledgment.')
      if (!active()) throw Error('Sign in again to verify this transaction.')
      await cacheCatalog(ack.workspace)
      if (await complete(item, mock ? 'Mock acknowledgment' : 'Server acknowledgment')) {
        if (active()) apply(ack.workspace)
        announceRevision(ack.workspace.revision)
      }
    } catch (e) {
      await complete(item, message(e), failureStatus(e))
    }
  }
}
