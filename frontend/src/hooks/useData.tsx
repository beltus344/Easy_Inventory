import { workspace, announceRevision } from '@/api/contracts'
import { blockReason, installationId, localItems } from '@/offline/ownership'
import { env } from '@/config'
import { db } from '@/offline/database'
import { cacheCatalog, project } from '@/offline/repositories/sales'
import { useLiveQuery } from 'dexie-react-hooks'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, createContext, useContext, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { workspacePath } from '@/api/endpoints'
import { message } from '@/api/interceptors'
import { type Batch, type Change, type Data } from '@/types/domain'
import { useUser, useSession } from '@/stores/session'
import { Button } from '@/components/ui/button'
export const key = (id: string) => ['workspace', id]
const Context = createContext<Data | null>(null)
async function cache(data: Data) {
  if (env.VITE_ENABLE_OFFLINE)
    await cacheCatalog(data).catch((e) => toast.error('Local cache failed. ' + message(e)))
}
export function Workspace({ children }: { children: ReactNode }) {
  const user = useUser()
  const client = useQueryClient()
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('inventory-revisions')
    channel.onmessage = ({ data }) => {
      const current = client.getQueryData<Data>(key(user.id))
      if (current && typeof data === 'number' && data <= current.revision) return
      if (navigator.onLine) void client.invalidateQueries({ queryKey: key(user.id) })
    }
    return () => channel.close()
  }, [client, user.id])
  const pending = useLiveQuery(() => (env.VITE_ENABLE_OFFLINE ? db.syncQueue.toArray() : []), [])
  const q = useQuery({
    queryKey: key(user.id),
    queryFn: async ({ signal }) => {
      const result = await api.get<unknown>(workspacePath, { signal })
      const data = workspace(result.data, client.getQueryData<Data>(key(user.id))?.revision)
      if (signal.aborted) throw Error('Session changed.')
      await cache(data)
      // Another save or sale acknowledgment can finish during the IndexedDB write.
      const latest = client.getQueryData<Data>(key(user.id))
      return latest && latest.revision > data.revision ? latest : data
    },
    refetchOnWindowFocus: () => (navigator.onLine ? 'always' : false),
    refetchOnReconnect: 'always',
    staleTime: 30000,
    gcTime: Infinity,
  })
  if (!q.data)
    return q.isPending ? (
      <div className="skeleton p-5" role="status">
        Loading workspace…
      </div>
    ) : (
      <div className="center-page stack">
        <p role="alert">{message(q.error)}</p>
        <Button onClick={() => q.refetch()}>Retry</Button>
      </div>
    )
  return (
    <Context.Provider value={pending?.length ? project(q.data, pending, user.id) : q.data}>
      {children}
    </Context.Provider>
  )
}
export const useData = () => useContext(Context)!
export function useSave() {
  const client = useQueryClient(),
    user = useUser(),
    d = useData()
  return async (action: string, ...changes: Change[]) => {
    try {
      if (env.VITE_ENABLE_OFFLINE) {
        const reason = blockReason(
          localItems(await db.syncQueue.toArray(), installationId(d)),
          changes,
          user.id,
        )
        if (reason) throw Error(reason)
      }
      const payload: Batch = { revision: d.revision, changes, action }
      const result = await api.post<Data>(workspacePath, payload)
      const data = workspace(result.data, d.revision + 1)
      if (useSession.getState().user !== user) return false
      await cache(data)
      if (useSession.getState().user !== user) return false
      client.setQueryData<Data>(key(user.id), (prev) =>
        prev && prev.revision > data.revision ? prev : data,
      )
      announceRevision(data.revision)
      toast.success(action)
      return true
    } catch (e) {
      toast.error(message(e))
      void client.invalidateQueries({ queryKey: key(user.id) })
      return false
    }
  }
}
