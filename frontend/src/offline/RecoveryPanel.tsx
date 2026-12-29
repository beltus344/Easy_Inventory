import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/shared/Common'
import { useData, key } from '@/hooks/useData'
import { useUser, useSession } from '@/stores/session'
import { can } from '@/constants/access'
import { message } from '@/api/interceptors'
import { download } from '@/utils/files'
import { today } from '@/utils/format'
import { type Data } from '@/types/domain'
import { exportPending, restorePending, validateRecovery } from './recovery'

export function Recovery() {
  const user = useUser(),
    d = useData(),
    client = useQueryClient()
  const [health, set] = useState('Checking terminal storage…')
  const [file, select] = useState<{ data: unknown; count: number }>()
  const [error, fail] = useState('')
  async function inspect(request = false) {
    try {
      const storage = navigator.storage
      const persistent = request ? await storage?.persist?.() : await storage?.persisted?.()
      const estimate = await storage?.estimate?.()
      const mb = (n: number) => (n / 1048576).toFixed(1) + ' MB'
      set(
        (persistent
          ? 'Persistent storage granted.'
          : 'Persistence unavailable or not granted. Browser data may be evicted.') +
          ' ' +
          (estimate?.quota
            ? mb(estimate.usage || 0) + ' used of ' + mb(estimate.quota)
            : 'Usage unavailable.'),
      )
    } catch {
      set('Storage diagnostics unavailable. Keep a protected recovery copy.')
    }
  }
  useEffect(() => {
    void inspect()
  }, [])
  return (
    <section className="stack">
      <h3>Terminal recovery</h3>
      <p role="status">{health}</p>
      <Button variant="outline" onClick={() => inspect(true)}>
        Request persistent storage
      </Button>
      <p>
        Keep these files private. Pending invoices contain billing details. Browser storage is not a
        permanent backup.
      </p>
      {can(user, 'write:billing') && (
        <>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                const data = await exportPending(d, user.id)
                if (!data.items.length) {
                  toast.info('No pending sales for this account.')
                  return
                }
                const json = JSON.stringify(data)
                if (new Blob([json]).size > 25000000)
                  throw Error(
                    'Recovery package exceeds 25 MB. Keep this profile and contact a supervisor.',
                  )
                download('pending-' + today() + '.json', json, 'application/json')
              } catch (e) {
                fail(message(e))
              }
            }}
          >
            Export my pending sales
          </Button>
          <label>
            Validate pending sales file
            <input
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                select(undefined)
                fail('')
                if (!f) return
                try {
                  if (f.size > 25000000) throw Error('Recovery file exceeds 25 MB.')
                  const data: unknown = JSON.parse(await f.text())
                  select({ data, count: validateRecovery(data, d, user.id).length })
                } catch {
                  fail(
                    'Invalid, inconsistent or foreign recovery file. Use the original business, terminal and account.',
                  )
                }
              }}
            />
          </label>
          {file && (
            <Confirm
              label="Restore for review"
              description={
                'Check ' +
                file.count +
                ' transactions and restore only missing entries for manual review on this terminal?'
              }
              run={async () => {
                try {
                  const base = client.getQueryData<Data>(key(user.id))
                  if (!base || useSession.getState().user !== user)
                    throw Error('Sign in again before recovery.')
                  const added = await restorePending(file.data, base, user.id)
                  select(undefined)
                  toast.info(
                    added + ' restored for review · ' + (file.count - added) + ' already present',
                  )
                } catch (e) {
                  fail(message(e))
                }
              }}
            />
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
