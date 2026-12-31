import { useState, useRef, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { foundation } from '@/api/client'
import { asPaise } from '@/api/finance'
import { message } from '@/api/interceptors'
import { money, quantity, type Shift } from '@/api/register'
import { db } from '@/offline/database'
import {
  catalog,
  journal,
  decimal,
  remaining,
  quote,
  recordSale,
  restore,
  recovery,
  ensure,
  type Entry,
  type Selection,
  type Session,
  type Item,
} from '@/offline/pilot'
import {
  active,
  authorizeRecovery,
  command,
  pair,
  confirmPair,
  refresh,
  seal,
  statusOf,
  stock,
  synchronize,
} from '@/offline/sync/pilot'

function useAction() {
  const [busy, set] = useState(false),
    lock = useRef(false)
  const client = useQueryClient()
  async function run(fn: () => Promise<unknown>) {
    if (lock.current) return
    lock.current = true
    set(true)
    try {
      await fn()
    } catch (e) {
      toast.error(message(e))
    } finally {
      lock.current = false
      set(false)
      void client.invalidateQueries({ queryKey: ['offline'] })
    }
  }
  return { busy, run }
}

export function Supervise({ shift }: { shift: Shift }) {
  const [open, show] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => show(true)}>
        Offline control
      </Button>
      {open && (
        <Dialog title="Offline control" onClose={() => show(false)} wide>
          <Review shift={shift} />
        </Dialog>
      )}
    </>
  )
}

function Review({ shift }: { shift: Shift }) {
  const { busy, run } = useAction()
  const [term, search] = useState(''),
    [code, display] = useState(''),
    [reason, set] = useState('')
  const [selected, allocate] = useState<Record<string, { quantity: string; version: number }>>({})
  const result = useQuery({ queryKey: ['offline', 'review', shift.id], queryFn: () => statusOf(shift) })
  const data = result.data
  const options = useQuery({
    queryKey: ['offline', 'stock', shift.id, term],
    enabled: data?.state === 'none',
    queryFn: async () =>
      stock.parse(
        (await foundation.get('offline/stock/', { params: { shift: shift.id, search: term } })).data,
      ),
  })
  function decide(action: string) {
    void run(async () => {
      ensure(reason.trim(), 'Enter a reason.')
      if (action === 'issue') {
        const allocations = Object.entries(selected)
          .filter(([, row]) => row.quantity)
          .map(([balance, row]) => ({ balance, ...row }))
        ensure(allocations.length, 'Choose stock to allocate.')
        const receipt = await command('offline/issue', shift, { allocations, reason })
        display(receipt.pairing ?? '')
      } else {
        await command('offline/review', shift, {
          grant: data?.grant,
          version: data?.version,
          action,
          reason,
        })
        display('')
      }
      set('')
    })
  }
  return (
    <div className="stack">
      <div className="row between">
        <b>
          {shift.cashier} · {shift.name} · {shift.location}
        </b>
        <Button variant="outline" onClick={() => void result.refetch()}>
          Refresh status
        </Button>
      </div>
      {(result.error || options.error) && <p role="alert">{message(result.error || options.error)}</p>}
      {code && data?.state === 'pairing' && (
        <div className="panel">
          <b>One-time pairing code</b>
          <p className="break-all" data-testid="pair-code">
            {code}
          </p>
          Enter privately at this till within ten minutes.
        </div>
      )}
      {data && (
        <>
          <p>
            Authorization · {data.state}{' '}
            {data.expires && ' · Expires ' + new Date(data.expires).toLocaleString()}
          </p>
          {data.state === 'none' ? (
            <>
              <p>
                Reserve exact base quantities. One grant per shift for up to eight hours, 100 sales or
                ₹25,000. Unused stock stays reserved until independent reconciliation.
              </p>
              <label>
                Filter by SKU
                <input value={term} onChange={(e) => search(e.target.value)} />
              </label>
              {options.data?.map((row) => (
                <label key={row.balance}>
                  {[row.sku, row.batch, row.serial].filter(Boolean).join(' · ')} ·{' '}
                  {quantity(row.available)} {row.unit} free
                  <input
                    aria-label={'Reserve ' + row.sku + ' ' + row.batch + ' ' + row.serial}
                    inputMode="decimal"
                    value={selected[row.balance]?.quantity ?? ''}
                    onChange={(e) =>
                      allocate({
                        ...selected,
                        [row.balance]: { version: row.version, quantity: e.target.value },
                      })
                    }
                  />
                </label>
              ))}
              {options.data?.length === 0 && <p>No eligible stock at this site.</p>}
            </>
          ) : (
            <>
              {data.allowances.map((a) => (
                <p key={a.allowance}>
                  {[a.sku, a.batch, a.serial].filter(Boolean).join(' · ')} · {quantity(a.consumed)}{' '}
                  posted of {quantity(a.allocated)} allocated
                </p>
              ))}
              {data.submissions.map((s) => (
                <div key={s.id} className="break-all">
                  <b>
                    #{s.sequence} · {s.state} · {money(s.amount)}
                  </b>{' '}
                  · {s.id}
                  <p>
                    {s.detail} {s.lines.map((l) => l.sku + ' × ' + l.quantity).join(', ')}
                  </p>
                </div>
              ))}
              {data.reviews.map((r) => (
                <p key={r.at}>
                  {new Date(r.at).toLocaleString()} · {r.action} · {r.reason}
                </p>
              ))}
              {data.manifest ? (
                <p>
                  Sealed by cashier · {data.manifest.fingerprints.length} sales ·{' '}
                  {money(data.manifest.total)}. Compare receipts, drawer and remaining goods before
                  release.
                </p>
              ) : (
                <p>
                  Unsent sales may still exist. Preserve the original profile. Investigation records a
                  note and leaves stock reserved.
                </p>
              )}
            </>
          )}
          {data.state !== 'released' && (
            <>
              <label>
                Review reason
                <input required maxLength={240} value={reason} onChange={(e) => set(e.target.value)} />
              </label>
              <div className="row wrap">
                {(data.state === 'none'
                  ? [['issue', 'Issue offline grant']]
                  : data.manifest
                    ? [['release', 'Verify and release stock']]
                    : [
                        ['investigate', 'Record investigation'],
                        ...(data.state === 'revoked' ? [] : [['revoke', 'Revoke grant']]),
                      ]
                ).map(([verb, label]) => (
                  <Button key={verb} disabled={busy || !reason.trim()} onClick={() => decide(verb)}>
                    {label}
                  </Button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

function LocalCounter({
  items,
  entries,
  session,
  removed,
  disabled,
  done,
}: {
  items: Item[]
  entries: Entry[]
  session: Session
  removed: string[]
  disabled: boolean
  done: (entry: Entry) => void
}) {
  const [cart, set] = useState<Selection[]>([]),
    [term, search] = useState(''),
    [cash, pay] = useState(''),
    [busy, saving] = useState(false)
  const key = useRef(crypto.randomUUID())
  let total = 0n,
    issue = ''
  try {
    if (cart.length) total = quote(items, entries, cart, removed).total
  } catch (e) {
    issue = message(e)
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled) return
    saving(true)
    try {
      const sale = await recordSale(session, cart, asPaise(cash), key.current, () =>
        active(session.shift),
      )
      key.current = crypto.randomUUID()
      set([])
      pay('')
      done(sale)
    } catch (e) {
      toast.error(message(e))
    } finally {
      saving(false)
    }
  }
  const choices = items.filter(
    (i) =>
      !removed.includes(i.allowance) &&
      remaining(i, entries) > 0 &&
      (i.barcodes.includes(term) ||
        [i.sku, i.name, i.variant, i.serial, i.batch]
          .join(' ')
          .toLowerCase()
          .includes(term.toLowerCase())),
  )
  const select = (i: Item) => {
    if (!cart.some((l) => l.allowance === i.allowance))
      set([...cart, { allowance: i.allowance, quantity: '1' }])
    search('')
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Offline product or barcode
        <input
          value={term}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              const scan = e.currentTarget.value.trim()
              const matches = choices.filter((i) => i.barcodes.includes(scan))
              if (matches.length === 1) select(matches[0])
              else toast.error('Select one exact product and stock lot.')
            }
          }}
        />
      </label>
      <div className="tiles">
        {choices.slice(0, 24).map((i) => (
          <button type="button" className="panel" key={i.allowance} onClick={() => select(i)}>
            <b>
              {i.name} {i.variant}
            </b>
            {[i.sku, i.batch, i.serial, i.expiry].filter(Boolean).join(' · ')}
            <strong>
              {money(i.price)} / {i.unit}
            </strong>
            {decimal(remaining(i, entries))} left
          </button>
        ))}
      </div>
      {!choices.length && <p>No matching allocated stock.</p>}
      {cart.map((l) => (
        <div className="row wrap" key={l.allowance}>
          <label>
            {items.find((i) => i.allowance === l.allowance)?.sku} · Base quantity
            <input
              inputMode="decimal"
              required
              value={l.quantity}
              onChange={(e) => set(cart.map((v) => (v === l ? { ...v, quantity: e.target.value } : v)))}
            />
          </label>
          <Button type="button" variant="outline" onClick={() => set(cart.filter((v) => v !== l))}>
            Remove line
          </Button>
        </div>
      ))}
      {issue && <p role="alert">{issue}</p>}
      <div className="row wrap">
        <b>Offline total {money(String(total))}</b>
        <label>
          Cash tendered offline (₹)
          <input value={cash} required inputMode="decimal" onChange={(e) => pay(e.target.value)} />
        </label>
        <Button disabled={disabled || busy || !total}>Record provisional sale</Button>
      </div>
    </form>
  )
}

function Ticket({ entry, close }: { entry: Entry; close: () => void }) {
  const sale = entry.body
  return (
    <Dialog title="Provisional receipt" onClose={close}>
      <article className="invoice stack">
        <b>Locally recorded · {entry.status} · No tax invoice</b>
        <p className="break-all">
          #{entry.sequence} · {entry.id}
        </p>
        <p>{new Date(sale.created).toLocaleString()}</p>
        {sale.lines.map((l) => (
          <p key={l.allowance}>
            {l.name} {l.variant} · {l.sku} {l.batch} {l.serial} · {l.quantity} {l.unit} ×{' '}
            {money(l.price)}
          </p>
        ))}
        <b>
          Cash {money(sale.tender.tendered)} · Change {money(sale.change)} · Retained{' '}
          {money(sale.tender.amount)}
        </b>
        <Button className="no-print" onClick={() => window.print()}>
          Print provisional receipt
        </Button>
      </article>
    </Dialog>
  )
}

export function OfflineRegister({ shift, view }: { shift: Shift; view: (id: string) => void }) {
  const client = useQueryClient()
  const [open, toggle] = useState(false),
    [ticket, show] = useState<Entry>(),
    [storage, info] = useState('')
  const { busy, run } = useAction()
  const query = useQuery({
    queryKey: ['offline', 'cashier', shift.operator, shift.id],
    refetchInterval: 12000,
    refetchOnReconnect: 'always',
    gcTime: 0,
    queryFn: async () => {
      const state = await statusOf(shift).catch(async (error) => {
        if (isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0)) {
          await db.grants.where('shift').equals(shift.id).modify({ locked: true })
        }
        throw error
      })
      const grant = state.grant
      if (!grant) return { state }
      const p = await db.grants.get(grant)
      if (!p || p.operator !== shift.operator || p.shift !== shift.id) return { state }
      if (state.state !== 'active' || state.device !== p.device || p.sealId) {
        await db.grants.update(grant, { locked: true, closed: state.state === 'released' })
        if (state.device === p.device && ['expired', 'revoked'].includes(state.state)) {
          if (await synchronize(shift, grant)) void client.invalidateQueries({ queryKey: ['register'] })
        }
        return { state }
      }
      try {
        const session = await refresh(shift, p)
        if (await synchronize(shift, grant)) void client.invalidateQueries({ queryKey: ['register'] })
        return { state, session }
      } catch (error) {
        if (isAxiosError(error) && (!error.response || error.response.status >= 500)) throw error
        await db.grants.update(grant, { locked: true })
        return { state, problem: message(error) }
      }
    },
  })
  const data = query.data?.state,
    grant = data?.grant
  const local = useLiveQuery(
    async () =>
      grant
        ? {
            profile: await db.grants.get(grant),
            items: await catalog(grant),
            entries: await journal(grant),
          }
        : null,
    [grant],
  )
  const p = local?.profile,
    entries = local?.entries ?? [],
    items = local?.items ?? []
  const pending = entries.filter((e) => e.status !== 'accepted')
  const offline =
    isAxiosError(query.error) && (!query.error.response || query.error.response.status >= 500)
  const session = query.data?.session
  const total = entries.reduce((t, e) => t + BigInt(e.body.tender.amount), 0n)
  const expired = !!data?.expires && Date.parse(data.expires) <= Date.now()
  const blocked =
    !!shift.checkouts.length ||
    expired ||
    p?.locked ||
    !offline ||
    !!p?.sealId ||
    !session ||
    pending.some((e) => ['rejected', 'conflict', 'review'].includes(e.status))
  const retry = async () => {
    if (grant && p?.feed) await synchronize(shift, grant, true)
    const result = await query.refetch()
    if (result.isError) return
    void client.invalidateQueries({ queryKey: ['register'] })
  }
  return (
    <section className="panel stack">
      <div className="row between wrap">
        <div role="status">
          <b>
            {offline
              ? navigator.onLine
                ? 'Backend unreachable'
                : 'Offline'
              : query.error
                ? 'Authorization unavailable'
                : data
                  ? 'Online'
                  : 'Checking register…'}
          </b>
          {grant && (
            <>
              {' '}
              · {expired ? 'Authorization expired' : data.state} · {pending.length} pending ·{' '}
              {money(String(total))} local sales
            </>
          )}
        </div>
        <Button
          variant="outline"
          onClick={() => {
            toggle(!open)
            void query.refetch()
          }}
        >
          {open ? 'Hide offline controls' : 'Offline register'}
        </Button>
      </div>
      {open && (
        <>
          <div className="row wrap">
            <Button disabled={busy || query.isFetching} onClick={() => void run(retry)}>
              Check and synchronize
            </Button>
            {query.isFetching && <span>Checking server…</span>}
            <Button
              variant="outline"
              onClick={() =>
                void run(async () => {
                  const persistent = await navigator.storage?.persist?.()
                  const space = await navigator.storage?.estimate?.()
                  info(
                    (persistent ? 'Persistent storage' : 'Best-effort storage') +
                      (space?.quota
                        ? ' · ' +
                          Math.round((space.quota - (space.usage ?? 0)) / 1048576) +
                          ' MB available'
                        : ' · Quota unknown'),
                  )
                })
              }
            >
              Check storage
            </Button>
            {storage}
          </div>
          {query.data?.problem && <p role="alert">{query.data.problem}</p>}
          {query.error && !offline && <p role="alert">{message(query.error)}</p>}
          {!grant ? (
            <p>
              Ask a different Manager to issue stock from Sales → Shifts → Offline control. Keep this
              page open during a network outage.
            </p>
          ) : (
            <>
              <p>
                {shift.name} · {shift.location} ·{' '}
                {data.expires && 'Until ' + new Date(data.expires).toLocaleString()} · Cash only · No
                discounts or refunds
              </p>
              {data.state === 'pairing' &&
                (p ? (
                  <Button disabled={busy} onClick={() => void run(() => confirmPair(shift, p))}>
                    Resume pairing
                  </Button>
                ) : (
                  <form
                    className="row wrap"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const code = String(new FormData(e.currentTarget).get('code'))
                      void run(() => pair(shift, grant, code.trim()))
                    }}
                  >
                    <label>
                      One-time pairing code
                      <input required type="password" name="code" autoComplete="off" />
                    </label>
                    <Button disabled={busy}>Pair this browser</Button>
                  </form>
                ))}
              {data.device && !p && (
                <p role="alert">Only the enrolled browser profile can recover this grant.</p>
              )}
              {!data.device && data.state === 'revoked' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      command('offline/seal', shift, { grant, fingerprints: [], total: '0' }),
                    )
                  }
                >
                  Confirm no device or local sales
                </Button>
              )}
              {p && (
                <>
                  <p>
                    Opening {money(shift.opening)} · Server expected {money(shift.expected)} · Local cash
                    awaiting confirmation{' '}
                    {money(String(pending.reduce((v, e) => v + BigInt(e.body.tender.amount), 0n)))}.
                    Verify uncertain transactions before counting.
                  </p>
                  {session && p.feed && (
                    <>
                      <p>
                        {entries.length} of 100 sales · {money(String(total))} of ₹25,000 ·{' '}
                        {items.length} allocations.{' '}
                        {blocked
                          ? 'Local checkout locked. Keep pending work in this profile.'
                          : 'Disconnected cash checkout available.'}
                      </p>
                      <LocalCounter
                        items={items}
                        entries={entries}
                        session={session}
                        removed={JSON.parse(p.feed.evidence).removed}
                        disabled={!!blocked}
                        done={show}
                      />
                    </>
                  )}
                  <div className="row wrap">
                    <Button
                      variant="outline"
                      disabled={!entries.length}
                      onClick={() =>
                        void run(async () => {
                          const url = URL.createObjectURL(
                            new Blob([recovery(grant, entries)], { type: 'application/json' }),
                          )
                          const link = document.createElement('a')
                          link.href = url
                          link.download = 'offline-' + grant + '.json'
                          link.click()
                          setTimeout(() => URL.revokeObjectURL(url), 1000)
                        })
                      }
                    >
                      Export recovery file
                    </Button>
                    <label>
                      Restore signed journal
                      <input
                        disabled={busy}
                        type="file"
                        accept=".json"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.currentTarget.value = ''
                          if (file)
                            void run(async () => {
                              ensure(file.size <= 25000000, 'Recovery file too large.')
                              const count = await restore(p, shift, await file.text(), (fingerprints) =>
                                authorizeRecovery(shift, p, fingerprints),
                              )
                              toast.success(count + ' transactions restored')
                            })
                        }}
                      />
                    </label>
                    {!p.closed && !data.manifest && data.device && (
                      <Button
                        disabled={busy || pending.length > 0 || offline || !!shift.checkouts.length}
                        onClick={() => void run(() => seal(shift, grant))}
                      >
                        End offline sales and seal manifest
                      </Button>
                    )}
                  </div>
                  {entries.map((e) => (
                    <div key={e.id} className="row between wrap">
                      <div className="break-all">
                        <b>
                          #{e.sequence} · {money(e.body.tender.amount)} · {e.status}
                        </b>{' '}
                        · {e.id}
                        <p>{e.detail}</p>
                      </div>
                      <Button variant="outline" onClick={() => show(e)}>
                        Provisional receipt
                      </Button>
                      {e.status === 'accepted' && (
                        <Button onClick={() => view(e.id)}>Server receipt</Button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
      {ticket && (
        <Ticket
          entry={entries.find((e) => e.id === ticket.id) ?? ticket}
          close={() => show(undefined)}
        />
      )}
    </section>
  )
}
