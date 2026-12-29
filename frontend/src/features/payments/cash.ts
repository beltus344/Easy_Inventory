import { outstanding, type Data, type Row } from '@/types/domain'
import { terminalId } from '@/offline/identity'
import { env } from '@/config'
const currency = env.VITE_DEFAULT_CURRENCY
export function drawer(operator: string, location: string, shift = '', terminal = terminalId()) {
  return { operator, location, shift, terminal, currency, channel: shift ? 'Drawer' : 'Outside drawer' }
}
export function openShift(d: Data, operator: string, location: string, terminal = terminalId()) {
  return d.shifts.find(
    (s) =>
      s.operator === operator &&
      s.location === location &&
      s.status === 'Open' &&
      (s.terminal || terminal) === terminal &&
      (s.currency || currency) === currency,
  )
}
function amount(value: string) {
  if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(+value))
    throw Error('Invalid cash amount in paise.')
  return +value
}
export function settlement(d: Data, row: Row, operator: string, p: Row) {
  if (!row.supplier && (row.original || d.sales.some((s) => s.original === row.id)))
    throw Error('Document reversed.')
  const due = outstanding(d, row)
  if (d.payments.some((r) => r.id === p.id)) throw Error('Payment already recorded.')
  if (amount(p.amount) <= 0 || +p.amount > Math.abs(due))
    throw Error('Check the amount against the remaining balance.')
  const shift = openShift(d, operator, row.location)
  return {
    ...p,
    ...drawer(operator, row.location, shift?.id),
    name: row.name,
    document: row.id,
    customer: row.customer || '',
    supplier: row.supplier || '',
    amount: String(Math.sign(due) * Number(p.amount)),
    at: new Date().toISOString(),
  }
}
export const movementKinds = ['Deposit', 'Withdrawal', 'Adjustment in', 'Adjustment out']
export function events(s: Row): Row[] {
  return JSON.parse(s.events || '[]')
}
export function cashEvent(s: Row, r: Row) {
  const entries = events(s)
  if (entries.some((e) => e.id === r.id)) throw Error('Movement already recorded.')

  if (
    s.status !== 'Open' ||
    !movementKinds.includes(r.kind) ||
    !r.reason.trim() ||
    amount(r.amount) <= 0
  )
    throw Error('An open shift, amount and reason are required.')
  const item = {
    ...r,
    ...drawer(s.operator, s.location, s.id, s.terminal),
    at: new Date().toISOString(),
    amount: String(
      ['Withdrawal', 'Adjustment out'].includes(r.kind) ? -Number(r.amount) : Number(r.amount),
    ),
  }
  return { ...s, events: JSON.stringify([...entries, item]) }
}
export function reconcile(s: Row, payments: Row[], count = s.count) {
  const seen = new Set<string>()
  let expected = amount(s.opening)
  const movements: Row[] = []
  for (const p of [...payments.filter((p) => p.method === 'Cash'), ...events(s)]) {
    if (
      p.shift !== s.id ||
      p.location !== s.location ||
      p.operator !== s.operator ||
      (p.terminal || (s.terminal ? '' : terminalId())) !== (s.terminal || terminalId()) ||
      (p.currency || currency) !== (s.currency || currency) ||
      seen.has(p.id)
    )
      continue
    seen.add(p.id)
    const delta = amount(p.amount) * (p.supplier ? -1 : 1)
    expected += delta
    if (!Number.isSafeInteger(expected)) throw Error('Cash total exceeds the supported range.')
    movements.push({ ...p, delta: String(delta) })
  }
  const variance = count !== undefined ? amount(count) - expected : undefined
  if (variance !== undefined && !Number.isSafeInteger(variance))
    throw Error('Cash variance exceeds supported range.')
  return {
    expected,
    variance,
    movements,
    result:
      variance === undefined ? 'Open' : variance < 0 ? 'Shortage' : variance > 0 ? 'Excess' : 'Balanced',
  }
}
