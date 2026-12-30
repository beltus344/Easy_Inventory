import { useRegisterSW } from 'virtual:pwa-register/react'
import { useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { unfinishedWork } from '@/offline/update'
import { env, mock } from '@/config'
import { Button } from '@/components/ui/button'
export function PWA() {
  const path = useLocation().pathname
  const {
    needRefresh: [refresh],
    updateServiceWorker,
  } = useRegisterSW()
  // Only inspect a legacy production queue when a shell replacement is actually pending.
  const active = useLiveQuery(
    async () => {
      if (!mock && !refresh) return true
      return env.VITE_ENABLE_OFFLINE && (await unfinishedWork())
    },
    [refresh],
    true,
  )
  if (!refresh || active || ['/pos', '/billing', '/sales'].includes(path)) return null
  return (
    <div className="panel fixed bottom-3 right-3 z-40 row">
      Update available<Button onClick={() => updateServiceWorker(true)}>Reload</Button>
    </div>
  )
}
