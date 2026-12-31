import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { toast } from 'sonner'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import { Title } from '@/components/shared/Common'
import { Table } from '@/components/tables/Table'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useUser } from '@/stores/session'
import { record } from '@/types/domain'

const location = z.object({ id: z.uuid(), name: z.string(), code: z.string() })
const account = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  version: z.int().positive(),
  roles: z.array(z.string()),
  branches: z.array(z.uuid()),
  warehouses: z.array(z.uuid()),
  terminals: z.array(z.uuid()),
  active: z.boolean(),
})
type Account = z.infer<typeof account>
async function directory<T>(path: string, schema: z.ZodType<T>, signal: AbortSignal, review?: boolean) {
  const items: T[] = []
  for (let page = 1; ; page++) {
    const { data } = await foundation.get(path + '/', {
      params: { page, page_size: 100, review },
      signal,
    })
    const result = z.object({ results: z.array(schema), next: z.string().nullable() }).parse(data)
    items.push(...result.results)
    if (!result.next) return items
  }
}
async function access(signal: AbortSignal, registers: boolean) {
  const [users, roles, branches, warehouses, pairs] = await Promise.all([
    directory('users', account, signal),
    directory('roles', z.object({ name: z.string() }), signal),
    directory('branches', location, signal),
    directory('warehouses', location.extend({ branch: z.uuid() }), signal),
    registers
      ? directory(
          'pos/terminals',
          z.object({ terminal: z.uuid(), name: z.string(), branch: z.uuid() }),
          signal,
          true,
        )
      : [],
  ])
  const terminals = [...new Map(pairs.map((t) => [t.terminal, t])).values()]
  return { users, roles, branches, warehouses, terminals, registers }
}
type Directory = Awaited<ReturnType<typeof access>>
const label = (place: z.infer<typeof location>) => place.name + ' · ' + place.code

export default function AccessSettings() {
  const user = useUser()
  const [editing, edit] = useState<Account | null>()
  const result = useQuery({
    queryKey: ['access', user.id],
    queryFn: ({ signal }) => access(signal, user.permissions?.includes('sales') ?? false),
    retry: false,
    staleTime: 0,
  })
  const data = result.data
  if (result.isError)
    return (
      <p role="alert">
        {message(result.error)} <Button onClick={() => result.refetch()}>Retry</Button>
      </p>
    )
  if (!data) return <p role="status">Loading accounts…</p>
  return (
    <>
      <Title
        name="Settings"
        note="Manage sign-in accounts within your assigned locations. Your own account and higher privileges are excluded."
      />
      <div className="row between wrap">
        <h2>User access</h2>
        {user.actions?.includes('add_user') && <Button onClick={() => edit(null)}>Create user</Button>}
      </div>
      <p>
        For independent approvals, assign Manager to a second person with access to each relevant branch
        and warehouse.
      </p>
      <Table
        title="Users"
        rows={data.users.map((u) =>
          record(
            {
              name: u.name,
              email: u.email,
              roles: u.roles.join(', '),
              branches: data.branches
                .filter((b) => u.branches.includes(b.id))
                .map(label)
                .join(', '),
              warehouses: data.warehouses
                .filter((w) => u.warehouses.includes(w.id))
                .map(label)
                .join(', '),
              status: u.active ? 'Active' : 'Inactive',
            },
            u.id,
          ),
        )}
        cols={[
          ['name', 'Name'],
          ['email', 'Email'],
          ['roles', 'Roles'],
          ['branches', 'Branches'],
          ['warehouses', 'Warehouses'],
          ['status', 'Status'],
        ]}
        actions={(r) => (
          <Button
            size="sm"
            variant="outline"
            onClick={() => edit(data.users.find((u) => u.id === r.id))}
          >
            Edit access
          </Button>
        )}
      />
      {editing !== undefined && (
        <AccessDialog data={data} target={editing} close={() => edit(undefined)} />
      )}
    </>
  )
}

function AccessDialog({
  data,
  target,
  close,
}: {
  data: Directory
  target: Account | null
  close: () => void
}) {
  const query = useQueryClient()
  const user = useUser()
  const [roles, setRoles] = useState(target?.roles ?? [])
  const [branches, setBranches] = useState(target?.branches ?? [])
  const [terminals, setTerminals] = useState(target?.terminals ?? [])
  const options = data.terminals.filter(
    (t) =>
      branches.includes(t.branch) &&
      roles.some((r) => ['Business Admin', 'Manager', 'Cashier'].includes(r)),
  )
  const [warehouses, setWarehouses] = useState(target?.warehouses ?? [])
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  function toggle(values: string[], id: string) {
    return values.includes(id) ? values.filter((v) => v !== id) : [...values, id]
  }
  const allowed = data.warehouses.filter((w) => branches.includes(w.branch))
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    fail('')
    const form = new FormData(e.currentTarget)
    const grants = {
      roles,
      branches,
      warehouses,
      ...(data.registers
        ? { terminals: terminals.filter((id) => options.some((t) => t.terminal === id)) }
        : {}),
    }
    try {
      if (target)
        await foundation.patch('users/' + target.id + '/access/', {
          ...grants,
          version: target.version,
          active: form.has('active'),
        })
      else
        await foundation.post('users/', {
          ...grants,
          name: form.get('name'),
          email: form.get('email'),
          password: form.get('password'),
        })
      await query.invalidateQueries({ queryKey: ['access', user.id] })
      toast.success(target ? 'Access updated' : 'User created')
      close()
    } catch (err) {
      fail(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={target ? 'Edit access' : 'Create user'}
      description={target ? target.email : 'Create a private sign-in account.'}
      onClose={() => {
        if (!busy) close()
      }}
    >
      <form onSubmit={submit} className="stack">
        {target ? (
          <>
            <label className="row">
              <input type="checkbox" name="active" defaultChecked={target.active} />
              Active account
            </label>
            <p>Saving changes signs this user out.</p>
          </>
        ) : (
          <>
            <label>
              Name
              <input required name="name" maxLength={120} />
            </label>
            <label>
              Email address
              <input required type="email" name="email" autoComplete="off" />
            </label>
            <label>
              New password
              <input
                required
                type="password"
                name="password"
                autoComplete="new-password"
                maxLength={256}
              />
            </label>
          </>
        )}
        <fieldset>
          <legend>Roles · choose at least one</legend>
          <div className="fields">
            {data.roles.map(({ name }) => (
              <label key={name} className="row">
                <input
                  type="checkbox"
                  checked={roles.includes(name)}
                  disabled={
                    name === 'Employee' ? roles.some((r) => r !== name) : roles.includes('Employee')
                  }
                  onChange={() => setRoles(toggle(roles, name))}
                />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Branches · choose at least one</legend>
          {data.branches.map((b) => (
            <label key={b.id} className="row">
              <input
                type="checkbox"
                checked={branches.includes(b.id)}
                onChange={() => {
                  const next = toggle(branches, b.id)
                  setBranches(next)
                  setWarehouses(
                    warehouses.filter((id) =>
                      data.warehouses.some((w) => w.id === id && next.includes(w.branch)),
                    ),
                  )
                }}
              />
              {label(b)}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Warehouses</legend>
          {allowed.length ? (
            allowed.map((w) => (
              <label key={w.id} className="row">
                <input
                  type="checkbox"
                  checked={warehouses.includes(w.id)}
                  onChange={() => setWarehouses(toggle(warehouses, w.id))}
                />
                {label(w)}
              </label>
            ))
          ) : (
            <p>No warehouses for the selected branches.</p>
          )}
        </fieldset>
        {data.registers && (
          <fieldset>
            <legend>POS terminals</legend>
            {options.length ? (
              options.map((t) => (
                <label className="row" key={t.terminal}>
                  <input
                    type="checkbox"
                    checked={terminals.includes(t.terminal)}
                    onChange={() => setTerminals(toggle(terminals, t.terminal))}
                  />
                  {t.name}
                </label>
              ))
            ) : (
              <p>Select an eligible role and branch to assign a till.</p>
            )}
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy || !roles.length || !branches.length}>
          {busy ? 'Saving…' : 'Save access'}
        </Button>
      </form>
    </Dialog>
  )
}
