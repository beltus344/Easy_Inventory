import { clearCatalog } from '@/offline/privacy'
import { useMemo, useState, type ReactNode, useEffect } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  PanelLeft,
  Search,
  Bell,
  LogOut,
  ChevronDown,
  ArrowLeft,
  WifiOff,
  ChevronRight,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useData } from '@/hooks/useData'
import { alerts } from '@/features/settings/alerts'
import { locations } from '@/types/domain'
import { Sync } from '@/offline/sync/Sync'
import { env } from '@/config'
import { Logo, Theme } from './AuthLayout'
import { useSession, useUser } from '@/stores/session'
import { can, type Module } from '@/constants/access'
import { api } from '@/api/client'
import { authPath } from '@/api/endpoints'
import { message } from '@/api/interceptors'
import { query } from '@/app/providers'
import { navigation, paths } from '@/app/navigation'
type Props = { page: Module; children: ReactNode }
export function DashboardLayout({ children, page }: Props) {
  const user = useUser(),
    [term, search] = useState('')
  const { online, setUser, location, setLocation } = useSession()
  const d = useData()
  const low = useMemo(() => (can(user, 'products') ? alerts(d, location) : []), [d, user, location])
  const [read, mark] = useState<string[]>([])
  const seen = new Set(read)
  const unseen = low.filter((p) => !seen.has(p.id + ':' + p.qty))
  const matches = d.products
    .filter((p) =>
      [p.name, p.sku, p.barcode, p.otherCodes, p.variant]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase()),
    )
    .slice(0, 6)
  const [compact, collapse] = useState(false)
  const [drawer, open] = useState(false)
  const [panel, show] = useState('')
  const navigate = useNavigate()
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        show('Search')
      }
      if (e.key === 'Escape') open(false)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  const links = paths.filter((p) => can(user, p) && p !== 'profile')
  const [label, , group] = navigation[page]
  function nav(p: Module) {
    const [name, Icon] = navigation[p]
    return (
      <NavLink
        key={p}
        title={name}
        to={'/' + p}
        className="row nav"
        onClick={() => {
          open(false)
          show('')
        }}
      >
        <Icon />
        <span>{name}</span>
      </NavLink>
    )
  }
  return (
    <div
      className={[
        'shell',
        compact ? 'compact' : '',
        drawer ? 'drawer' : '',
        page === 'pos' ? 'terminal' : '',
      ].join(' ')}
    >
      {drawer && <button className="scrim" aria-label="Close navigation" onClick={() => open(false)} />}
      <aside>
        <Link to="/" onClick={() => open(false)}>
          <Logo />
        </Link>
        <nav>
          {links.map((p, i) => (
            <div key={p}>
              {navigation[links[i - 1]]?.[2] !== navigation[p][2] && <small>{navigation[p][2]}</small>}
              {nav(p)}
            </div>
          ))}
        </nav>
        <button className="row identity" onClick={() => show('My account')}>
          <span className="avatar">
            {user.name
              .split(' ')
              .map((n) => n[0])
              .join('')}
          </span>
          <span>
            <b>{user.name}</b>
            <small>{user.role}</small>
          </span>
          <ChevronDown />
        </button>
      </aside>
      <div className="workspace">
        <header className="bar row between">
          <div className="row">
            {page === 'pos' ? (
              <Link to="/" aria-label="Exit POS">
                <ArrowLeft />
              </Link>
            ) : (
              <Button
                size="icon"
                variant="ghost"
                aria-label="Toggle navigation"
                aria-expanded={matchMedia('(max-width:900px)').matches ? drawer : !compact}
                onClick={() =>
                  matchMedia('(max-width:900px)').matches ? open(!drawer) : collapse(!compact)
                }
              >
                <PanelLeft />
              </Button>
            )}
            <span className="row crumb">
              {group}
              <ChevronRight />
              {label}
            </span>
          </div>
          <div className="row tools">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Search"
              title="Search (⌘ K)"
              onClick={() => show('Search')}
            >
              <Search />
            </Button>
            {!can(user, 'me') && (
              <select
                className="branch"
                aria-label="Location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              >
                <option value="">All locations</option>
                {locations(d).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
            <span
              role="status"
              aria-label={online ? 'Network online' : 'Network offline'}
              className={online ? 'status' : 'status error'}
            >
              {online ? <i /> : <WifiOff size={16} />}
              <span>{online ? 'Online' : 'Offline'}</span>
            </span>
            {env.VITE_ENABLE_OFFLINE && can(user, 'billing') && <Sync />}
            <Theme />
            <Button
              size="icon"
              variant="ghost"
              aria-label="Notifications"
              onClick={() => show('Notifications')}
            >
              <Bell />
              {unseen.length > 0 && <span className="sr-only">{unseen.length} alerts</span>}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="My account"
              onClick={() => show('My account')}
            >
              <span className="avatar">{user.name[0]}</span>
            </Button>
          </div>
        </header>
        <main className="content" key={page}>
          {children}
        </main>
      </div>
      {panel && (
        <Dialog title={panel} onClose={() => show('')}>
          {panel === 'Search' ? (
            <>
              <input
                aria-label="Search workspace"
                placeholder="Find pages, products or barcodes…"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              {links.filter((p) => navigation[p][0].toLowerCase().includes(term.toLowerCase())).map(nav)}
              {matches.map((p) => (
                <Link
                  key={p.id}
                  className="nav row"
                  onClick={() => show('')}
                  to={'/products?q=' + encodeURIComponent(p.sku)}
                >
                  {p.name} · {p.sku}
                </Link>
              ))}
            </>
          ) : panel === 'Notifications' ? (
            <div className="stack">
              <p>{online ? 'Connected to the network.' : 'Working offline.'}</p>
              <p>{unseen.length} unread stock alerts · This session only</p>
              {!low.length && <p>No stock alerts at this location.</p>}
              {!!unseen.length && (
                <Button variant="outline" onClick={() => mark(low.map((p) => p.id + ':' + p.qty))}>
                  Mark visible alerts read
                </Button>
              )}
              {low.map((p) => (
                <Link
                  key={p.id}
                  to={'/products?q=' + encodeURIComponent(p.sku)}
                  onClick={() => show('')}
                >
                  {p.site} · {p.name} · {p.status} · {p.qty} left
                </Link>
              ))}
            </div>
          ) : (
            <div className="stack user-dropdown">
              <p>
                {user.name} · {user.role}
              </p>
              {nav('profile')}
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await api.post(authPath('logout'), {})
                    await query.cancelQueries()
                    query.clear()
                    setUser(null)
                    navigate('/login', { replace: true })
                    await clearCatalog()
                  } catch (e) {
                    toast.error(message(e))
                  }
                }}
              >
                <LogOut />
                Sign out
              </Button>
            </div>
          )}
        </Dialog>
      )}
    </div>
  )
}
export function EmployeeLayout(props: Props) {
  return (
    <div className="employee">
      <DashboardLayout {...props} />
    </div>
  )
}
export function POSLayout(props: Props) {
  return <DashboardLayout {...props} />
}
