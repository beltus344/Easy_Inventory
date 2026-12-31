import { sessionUser } from '@/api/contracts'
import { clearCatalog } from '@/offline/privacy'
import { toast } from 'sonner'
import { PWA } from './PWA'
import { env, mock } from '@/config'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { authPath } from '@/api/endpoints'
import { useSession } from '@/stores/session'
import type { User } from '@/constants/access'
import Router from './router'
import { query } from './providers'
export default function App() {
  const [unavailable, warn] = useState(false)
  const [ready, setReady] = useState(false)
  const user = useSession((s) => s.user)
  const setUser = useSession((s) => s.setUser)
  useEffect(() => {
    const bootstrap = mock ? Promise.resolve() : api.get('auth/csrf/')
    bootstrap
      .then(() => api.get<User>(authPath('session')))
      .then((r) => {
        setUser(sessionUser(r.data, !mock))
      })
      .catch((e) => {
        setUser(null)
        warn(e?.response?.status !== 401)
      })
      .finally(() => setReady(true))
    function expire() {
      if (mock)
        void clearCatalog().catch(() => toast.error('Unable to remove cached catalog. Check storage.'))
      query.clear()
      setUser(null)
    }
    function update() {
      useSession.setState({ online: navigator.onLine })
    }
    function changed(e: StorageEvent) {
      if (!mock && e.key === 'register-session-ended') expire()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('session-expired', expire)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('session-expired', expire)
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [setUser])
  return ready ? (
    <>
      {unavailable && !user && (
        <div className="panel row wrap" role="status">
          Session service unavailable. Reconnect to sign in.
          <button className="link" onClick={() => location.reload()}>
            Retry
          </button>
        </div>
      )}
      <Router />
      {env.VITE_ENABLE_PWA && <PWA />}
    </>
  ) : (
    <main className="center-page">Opening workspace…</main>
  )
}
