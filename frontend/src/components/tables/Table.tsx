import { useState, type ReactNode } from 'react'
import {
  CircleAlert,
  TriangleAlert,
  CheckCircle2,
  ArrowUpDown,
  Download,
  Inbox,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Button } from '../ui/button'
import { type Row } from '@/types/domain'
import { dateLabel, money } from '@/utils/format'
import { download, csvCell as quote } from '@/utils/files'
export type Col = [string, string, ((r: Row) => ReactNode)?]
export const amount = (key = 'amount', label = 'Amount'): Col => [
  key,
  label,
  (r) => money(Number(r[key] || 0)),
]
export const badge = (key = 'status', label = 'Status'): Col => [
  key,
  label,
  (r) => (
    <span className="tag" data-state={r[key]}>
      {r[key] === 'Low' ? (
        <TriangleAlert size={13} />
      ) : r[key] === 'Out of stock' ? (
        <CircleAlert size={13} />
      ) : r[key] === 'Available' ? (
        <CheckCircle2 size={13} />
      ) : null}
      {r[key]}
    </span>
  ),
]
function display(key: string, value: string) {
  if (value && ['date', 'expiry', 'ordered'].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return dateLabel(value)
  return value || ''
}
export function sorted(input: Row[], key: string, desc: boolean) {
  return key
    ? [...input].sort(
        (a, b) =>
          String(a[key] ?? '').localeCompare(b[key] ?? '', 'en', { numeric: true }) * (desc ? -1 : 1),
      )
    : input
}
export function Table({
  title,
  rows,
  cols,
  actions,
  extra,
  size = 10,
  initial = '',
  reveal,
  compact = false,
}: {
  title: string
  rows: Row[]
  cols: Col[]
  actions?: (r: Row) => ReactNode
  extra?: ReactNode
  size?: number
  initial?: string
  reveal?: { id: string }
  compact?: boolean
}) {
  const [q, search] = useState(initial),
    [sort, order] = useState(''),
    [desc, reverse] = useState(false),
    [page, go] = useState(0),
    [filter, set] = useState(''),
    [selected, select] = useState('')
  const options = filter ? new Set(rows.map((r) => r[filter]).filter(Boolean)) : new Set<string>()
  const value = options.has(selected) ? selected : ''
  const filtered = sorted(
    rows.filter(
      (r) =>
        (!filter || !value || r[filter] === value) &&
        (!q.trim() ||
          cols.some(([k, , render]) => {
            const rendered = render?.(r)
            const text = typeof rendered === 'string' ? rendered : display(k, r[k])
            return [r[k], text].join(' ').toLowerCase().includes(q.trim().toLowerCase())
          })),
    ),
    sort,
    desc,
  )
  const end = Math.max(0, Math.ceil(filtered.length / size) - 1),
    at = Math.min(end, page)
  // Reveal each save once so later searches and page changes remain under the user's control.
  const [revealed, markRevealed] = useState<{ id: string }>()
  if (reveal && reveal !== revealed) {
    markRevealed(reveal)
    let index = filtered.findIndex((r) => r.id === reveal.id)
    if (index < 0) {
      search('')
      set('')
      select('')
      index = sorted(rows, sort, desc).findIndex((r) => r.id === reveal.id)
    }
    if (index >= 0) go(Math.floor(index / size))
  }
  function exportRows() {
    download(
      title + '.csv',
      [
        cols.map(([, l]) => quote(l)).join(','),
        ...filtered.map((r) =>
          cols
            .map(([k, , render]) => {
              const view = render?.(r)
              return quote(typeof view === 'string' ? view : display(k, r[k]))
            })
            .join(','),
        ),
      ].join('\r\n'),
    )
  }
  return (
    <section className={title === 'Products' ? 'panel data catalog' : 'panel data'}>
      <div className="row wrap between p-5">
        <h2>
          {title} <small>{filtered.length}</small>
        </h2>
        {extra}
        {!compact && (
          <div className="row wrap filters">
            <input
              aria-label={'Search ' + title}
              placeholder="Search…"
              value={q}
              onChange={(e) => {
                search(e.target.value)
                go(0)
              }}
            />
            <select
              aria-label="Filter column"
              value={filter}
              onChange={(e) => {
                set(e.target.value)
                select('')
              }}
            >
              <option value="">Filter by</option>
              {cols.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            {filter && (
              <select
                aria-label="Filter value"
                value={value}
                onChange={(e) => {
                  select(e.target.value)
                  go(0)
                }}
              >
                <option value="">All values</option>
                {[...options].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )}
            <Button variant="outline" size="sm" onClick={exportRows} disabled={!filtered.length}>
              <Download />
              Export
            </Button>
          </div>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {cols.map(([k, label]) => (
                <th key={k} aria-sort={sort === k ? (desc ? 'descending' : 'ascending') : 'none'}>
                  <button
                    onClick={() => {
                      reverse(k === sort && !desc)
                      order(k)
                    }}
                  >
                    {label}
                    <ArrowUpDown size={12} />
                  </button>
                </th>
              ))}
              {actions && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(at * size, at * size + size).map((r) => (
              <tr key={r.id}>
                {cols.map(([k, , render]) => (
                  <td data-field={k} key={k}>
                    {render ? render(r) : display(k, r[k]) || '—'}
                  </td>
                ))}
                {actions && (
                  <td className="actions">
                    <div className="row" role="group" aria-label={'Actions for ' + r.name}>
                      {actions(r)}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length ? (
        <div className="stack justify-items-center p-10 muted">
          <Inbox />
          <span role="status">{rows.length ? 'No matching records' : 'No records yet'}</span>
          {(q || value) && (
            <Button
              variant="outline"
              onClick={() => {
                search('')
                set('')
                select('')
                go(0)
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        end > 0 && (
          <footer className="row justify-end p-3 text-xs">
            Page {at + 1} of {end + 1}
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={!at}
              onClick={() => go(at - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={at === end}
              onClick={() => go(at + 1)}
            >
              <ChevronRight />
            </Button>
          </footer>
        )
      )}
    </section>
  )
}
