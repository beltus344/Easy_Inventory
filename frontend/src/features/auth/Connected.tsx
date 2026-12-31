import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, foundation } from '@/api/client'
import { authPath } from '@/api/endpoints'
import { message } from '@/api/interceptors'
import { Button } from '@/components/ui/button'
import { Logo, Theme } from '@/layouts/AuthLayout'
import { useSession, useUser } from '@/stores/session'
import { can, home } from '@/constants/access'
import { query } from '@/app/providers'

type Location = { id: string; name: string; code: string }
async function locations(resource: 'branches' | 'warehouses', branch?: string) {
  const result: Location[] = []
  for (let page = 1; ; page++) {
    const { data } = await foundation.get<{ results: Location[]; next: string | null }>(resource + '/', {
      params: { page, page_size: 100, branch },
    })
    result.push(...data.results)
    if (!data.next) return result
  }
}

function Locations() {
  const user = useUser()
  const [warehouse, selectWarehouse] = useState('')
  const [selected, choose] = useState('')
  const branches = useQuery({
    queryKey: ['branches', user.id],
    queryFn: () => locations('branches'),
    retry: false,
  })
  const branch = branches.data?.find((b) => b.id === selected)?.id ?? branches.data?.[0]?.id
  const warehouses = useQuery({
    queryKey: ['warehouses', user.id, branch],
    queryFn: () => locations('warehouses', branch),
    enabled: !!branch,
    retry: false,
  })
  if (branches.isError || warehouses.isError)
    return <p role="alert">Unable to load assigned locations. Refresh to retry.</p>
  if (!branches.data) return <p>Loading locations…</p>
  if (!branch) return <p>No active branch assigned.</p>
  const options = (rows: Location[]) =>
    rows.map((r) => (
      <option key={r.id} value={r.id}>
        {r.name} · {r.code}
      </option>
    ))
  return (
    <div className="fields">
      <label>
        Branch
        <select value={branch} onChange={(e) => choose(e.target.value)}>
          {options(branches.data)}
        </select>
      </label>
      <label>
        Warehouse
        <select
          key={branch}
          disabled={!warehouses.data?.length}
          value={warehouses.data?.find((w) => w.id === warehouse)?.id ?? warehouses.data?.[0]?.id ?? ''}
          onChange={(e) => selectWarehouse(e.target.value)}
        >
          {warehouses.data?.length ? (
            options(warehouses.data)
          ) : (
            <option>{warehouses.isPending ? 'Loading…' : 'No active warehouse assigned'}</option>
          )}
        </select>
      </label>
    </div>
  )
}

export default function Connected({ children }: { children: ReactNode }) {
  const user = useUser()
  const [busy, setBusy] = useState(false)
  async function logout() {
    setBusy(true)
    try {
      await api.post(authPath('logout'), {})
    } catch (e) {
      toast.error(message(e) + ' Local access locked. Reconnect to end the server session.')
    } finally {
      query.clear()
      useSession.getState().setUser(null)
      try {
        localStorage.setItem('register-session-ended', crypto.randomUUID())
      } catch {
        toast.error('Browser storage unavailable. Close the other register tabs.')
      }
      setBusy(false)
    }
  }
  return (
    <main className="stack mx-auto max-w-7xl p-5">
      <header className="row wrap between">
        <Logo />
        <div className="row wrap">
          <Link className="link" to={home(user)}>
            Home
          </Link>
          {(
            [
              'pos',
              'sales',
              'products',
              'categories',
              'inventory',
              'purchases',
              'customers',
              'suppliers',
              'accounting',
              'billing',
              'settings',
            ] as const
          )
            .filter((key) => can(user, key))
            .map((key) => (
              <Link key={key} className="link" to={'/' + key}>
                {key === 'pos' ? 'Point of sale' : key[0].toUpperCase() + key.slice(1)}
              </Link>
            ))}
          <Link className="link" to="/profile">
            Profile
          </Link>
          <Theme />
          <Button variant="outline" disabled={busy} onClick={logout}>
            Sign out
          </Button>
        </div>
      </header>
      {children || (
        <section className="panel stack">
          <h1>{user.name}</h1>
          <p>
            {user.email} · {user.role}
          </p>
          {can(user, 'branches') && <Locations />}
          <p role="status">
            Connected to Easy Inventory. Statutory issuance and financial posting are disabled.
          </p>
        </section>
      )}
    </main>
  )
}
