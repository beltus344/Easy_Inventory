import { useRegisterSW } from 'virtual:pwa-register/react'
import { useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/offline/database'
import { env } from '@/config'
import { Button } from '@/components/ui/button'
export function PWA() {
  const path = useLocation().pathname
  const {
    needRefresh: [refresh],
    updateServiceWorker,
  } = useRegisterSW()
  const active = useLiveQuery(
    async () =>
      env.VITE_ENABLE_OFFLINE && (await db.carts.filter((c) => c.cart.items.length > 0).count()) > 0,
    [],
    true,
  )
  if (!refresh || active || ['/pos', '/billing', '/sales'].includes(path)) return null
  return (
    <div className="panel fixed bottom-3 right-3 z-40 row">
      Update available<Button onClick={() => updateServiceWorker(true)}>Reload</Button>
    </div>
  )
}
