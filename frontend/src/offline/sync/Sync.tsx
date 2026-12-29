import type { Data } from '@/types/domain'
import { Recovery } from '../RecoveryPanel'
import { useEffect, useState, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useQueryClient } from '@tanstack/react-query'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { useUser, useSession } from '@/stores/session'
import { can } from '@/constants/access'
import { useData, key } from '@/hooks/useData'
import { message } from '@/api/interceptors'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/shared/Common'
import { installationId, localItems } from '../ownership'
import { terminalId } from '../identity'
import { db } from '../database'
import { flush } from './send'
import { mock } from '@/config'
import { locations, named } from '@/types/domain'

const labels = {
  pending: 'Pending',
  syncing: 'Synchronizing',
  failed: 'Retryable failure',
  conflict: 'Conflict',
  review: 'Manual review required',
}
export function Sync() {
  const user = useUser(),
    id = user.id,
    online = useSession((s) => s.online),
    client = useQueryClient(),
    d = useData()
  const installation = installationId(d),
    manual = d.settings[0]?.sync === 'Manual'
  const terminal = localItems(
    useLiveQuery(() => db.syncQueue.orderBy('created').toArray(), []) ?? [],
    installation,
  )
  const items = terminal.filter((p) => p.operator === id)
  const logs =
    useLiveQuery(
      async () =>
        (await db.syncLogs.where('operator').equals(id).sortBy('date'))
          .reverse()
          .filter((l) => l.installation === installation && l.terminal === terminalId()),
      [id, installation],
    ) ?? []
  const last = logs.find((l) => l.ack)
  const [open, show] = useState(false)
  const run = useCallback(
    (force = false, only?: string) =>
      flush(
        id,
        (data) =>
          client.setQueryData<Data>(key(id), (prev) =>
            prev && prev.revision > data.revision ? prev : data,
          ),
        force,
        undefined,
        installation,
        () => useSession.getState().user === user,
        only,
      ).catch((e) => toast.error(message(e))),
    [client, id, installation, user],
  )
  useEffect(() => {
    if (!online || !items.length || manual) return
    void run()
    const timer = setInterval(() => void run(), 12000)
    return () => clearInterval(timer)
  }, [run, online, manual, items.length])
  const retryable = items.filter((r) => r.status !== 'review' && r.status !== 'conflict')
  const warning =
    terminal.length > items.length ||
    items.some((p) => ['failed', 'review', 'conflict'].includes(p.status))
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-label={'Pending sync: ' + items.length}
        title={'Synchronization · ' + terminal.length + ' on terminal'}
        onClick={() => show(true)}
      >
        {warning ? <TriangleAlert className="error" /> : <RefreshCw />}
        {items.length}
        {terminal.length > items.length && <small> / {terminal.length}</small>}
      </Button>
      {open && (
        <Dialog wide title="Synchronization" onClose={() => show(false)}>
          <div className="stack">
            <p>
              {mock ? 'Development mock' : 'Server'} · {online ? 'Network online' : 'Offline'} ·{' '}
              {manual ? 'Manual' : 'Automatic'} · Terminal {terminalId().slice(0, 8)}
            </p>
            <p>
              Last acknowledgment ·{' '}
              {last ? new Date(last.date).toLocaleString() : 'None recorded for this account'}
            </p>
            <h3>My pending transactions ({items.length})</h3>
            {!items.length && <p>No pending transactions for this account.</p>}
            {items.map((r) => (
              <section key={r.id} className="panel stack">
                <b>
                  {r.sale.name} · {labels[r.status]}
                </b>
                <small>
                  {user.name} · {named(locations(d), r.location)} ·{' '}
                  {r.shift ? 'Shift ' + r.shift.slice(0, 8) : 'Outside drawer'} ·{' '}
                  {new Date(r.created).toLocaleString()} · {r.attempts} attempts
                </small>
                {r.error && <p className="error">{r.error}</p>}
                {['conflict', 'review'].includes(r.status) && (
                  <p>
                    Reconcile stock, payment and access with an administrator before retrying. This
                    retains the original UUID.
                  </p>
                )}
                <Button
                  variant="outline"
                  disabled={!online || (r.status === 'syncing' && (r.until || 0) > Date.now())}
                  onClick={() => run(true, r.id)}
                >
                  Retry transaction
                </Button>
              </section>
            ))}
            <Button
              disabled={!online || !retryable.length}
              onClick={async () => {
                for (const row of retryable) await run(true, row.id)
              }}
            >
              Retry now
            </Button>
            <h3>Terminal queue · {terminal.length} total</h3>
            {terminal.length > items.length && (
              <p>
                {terminal.length - items.length} owned by other operators. Only their accounts can retry.
              </p>
            )}
            {can(user, 'write:settings') &&
              terminal.map((r) => (
                <div className="row wrap" key={r.id}>
                  <small>
                    Owner {r.operator} · {r.location} · {r.id.slice(0, 8)} · {labels[r.status]}
                  </small>
                  {r.status === 'syncing' && (
                    <Confirm
                      label="Release expired lease"
                      description="Only an expired lease can be released. The original operator keeps ownership."
                      run={async () => {
                        try {
                          await db.transaction('rw', db.syncQueue, db.syncLogs, async () => {
                            const active = await db.syncQueue.get(r.id)
                            if (
                              !active ||
                              active.status !== 'syncing' ||
                              (active.until || 0) > Date.now() ||
                              !can(useSession.getState().user!, 'write:settings')
                            )
                              throw Error('Lease is active or already resolved.')
                            await db.syncQueue.update(r.id, {
                              status: 'review',
                              lease: '',
                              until: 0,
                              error: 'Interrupted submission. Verify and retry.',
                            })
                            await db.syncLogs.add({
                              id: crypto.randomUUID(),
                              installation,
                              terminal: r.terminal,
                              operator: r.operator,
                              date: new Date().toISOString(),
                              message: 'Expired lease released by ' + user.id,
                            })
                          })
                        } catch (e) {
                          toast.error(message(e))
                        }
                      }}
                    />
                  )}
                </div>
              ))}
            <Recovery />
            <h3>Recent activity</h3>
            {logs.slice(0, 8).map((l) => (
              <small key={l.id}>
                {new Date(l.date).toLocaleString()} · {l.message}
              </small>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
