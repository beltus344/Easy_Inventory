import { useState, type ReactNode } from 'react'
import { Button } from '../ui/button'
import { Dialog } from '../ui/dialog'
export function Title({ name, note, children }: { name: string; note?: string; children?: ReactNode }) {
  return (
    <div className="row between wrap">
      <div>
        <h1>{name}</h1>
        {note && <p className="mt-1 text-sm">{note}</p>}
      </div>
      <div className="row wrap">{children}</div>
    </div>
  )
}
export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="metrics">
      {items.map(([key, value]) => (
        <div className="panel" key={key}>
          <p>{key}</p>
          <h2>{value}</h2>
        </div>
      ))}
    </div>
  )
}
export function Tabs({
  values,
  value,
  set,
  label,
}: {
  values: string[]
  value: string
  set: (s: string) => void
  label?: (value: string) => string
}) {
  return (
    <div className="tabs" role="group" aria-label="View">
      {values.map((t) => (
        <button
          className={value === t ? 'selected' : ''}
          key={t}
          aria-pressed={value === t}
          onClick={() => set(t)}
        >
          {label ? label(t) : t}
        </button>
      ))}
    </div>
  )
}
export function Confirm({
  label,
  description,
  run,
}: {
  label: string
  description: string
  run: () => Promise<unknown>
}) {
  const [open, show] = useState(false),
    [busy, set] = useState(false)
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => show(true)}>
        {label}
      </Button>
      {open && (
        <Dialog title={label} description={description} onClose={() => show(false)}>
          <div className="row justify-end mt-5">
            <Button variant="ghost" onClick={() => show(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                set(true)
                try {
                  if ((await run()) !== false) show(false)
                } finally {
                  set(false)
                }
              }}
            >
              Confirm
            </Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
export function Range({
  from,
  to,
  setFrom,
  setTo,
}: {
  from: string
  to: string
  setFrom: (v: string) => void
  setTo: (v: string) => void
}) {
  return (
    <div className="row date-range">
      <input
        type="date"
        aria-label="From date"
        max={to}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
      />
      –
      <input
        aria-label="To date"
        type="date"
        min={from}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      />
    </div>
  )
}
