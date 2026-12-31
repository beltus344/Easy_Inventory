import Dexie from 'dexie'
import { z } from 'zod'
import { context, till, type Shift } from '@/api/register'
import { mock, env } from '@/config'
import { db } from './database'

const id = z.uuid(),
  text = z.string(),
  hex = text.regex(/^[a-f0-9]{64}$/),
  amount = text.regex(/^\d{1,16}$/)
const quantity = text.regex(/^\d{1,14}(?:\.\d{1,6})?$/)
const snapshot = z.object({
  allowance: id,
  product: id,
  name: text,
  sku: text,
  variant: text,
  version: z.int().positive(),
  unit: text,
  serial: text.nullable(),
  batch: text.nullable(),
  expiry: text.nullable(),
  price: amount,
  digest: hex,
})
const allocation = snapshot.extend({
  allocated: quantity,
  balance: id,
  scale: z.int().min(0).max(6),
  nonTaxable: z.literal(true),
  active: z.literal(true),
  mrp: text.nullable(),
  barcodes: z.array(text),
  conversions: z.array(z.tuple([text, text, text])),
})
const owner = z.object({
  grant: id,
  shift: id,
  operator: id,
  device: id,
  installation: id,
  context: till.strict(),
})
const permit = owner
  .extend({
    issued: text,
    enrolled: text,
    expires: text,
    serverTime: text,
    action: z.literal('cash'),
    version: z.literal(1),
    limitCount: z.int().min(1).max(100),
    limitPaise: z.int().min(1).max(2500000),
    cursor: hex,
    removed: z.array(id),
    items: z.array(allocation.strict()).max(100),
    accepted: z.array(hex).max(100),
  })
  .strict()
const sale = owner
  .extend({
    commandId: id,
    payloadVersion: z.literal(1),
    sequence: z.int().positive().max(100),
    created: text,
    lines: z.array(snapshot.extend({ quantity }).strict()).min(1).max(100),
    tender: z.strictObject({ id, method: z.literal('Cash'), amount, tendered: amount }),
    change: amount,
  })
  .strict()
const evidence = z.strictObject({ body: sale, proof: hex, fingerprint: hex })
const bundle = z.strictObject({
  version: z.literal(1),
  grant: id,
  entries: z.array(evidence).min(1).max(100),
})
const signed = z.strictObject({ evidence: text, signature: hex })
export type Item = z.infer<typeof allocation> & { grant: string }
export type Entry = z.infer<typeof evidence> & {
  id: string
  grant: string
  sequence: number
  status: 'pending' | 'syncing' | 'uncertain' | 'retry' | 'accepted' | 'conflict' | 'rejected' | 'review'
  attempts: number
  next: number
  detail?: string
  ack?: { auditId: string; postedAt: string; commandId: string; fingerprint: string }
}
export type Profile = {
  grant: string
  shift: string
  operator: string
  device: string
  sign: CryptoKey
  verify?: CryptoKey
  pairId: string
  feed?: z.infer<typeof signed>
  cursor?: string
  count: number
  last: number
  closed?: boolean
  locked?: boolean
  sealId?: string
}
export type Session = { grant: string; shift: Shift; time: number; tick: number; server: number }
export type Selection = { allowance: string; quantity: string }

export function ensure(
  ok: unknown,
  reason = 'Offline evidence mismatch. Keep this profile and request review.',
): asserts ok {
  if (!ok) throw Error(reason)
}
export function canonical(data: unknown): string {
  if (Array.isArray(data)) return '[' + data.map(canonical).join(',') + ']'
  if (data !== null && typeof data === 'object')
    return (
      '{' +
      Object.entries(data)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    )
  return JSON.stringify(data)
}
const bytes = (s: string) => new TextEncoder().encode(s)
const raw = (s: string) => Uint8Array.from(hex.parse(s).match(/../g)!, (v) => parseInt(v, 16))
const encode = (v: ArrayBuffer) =>
  Array.from(new Uint8Array(v), (b) => b.toString(16).padStart(2, '0')).join('')
const sha = (s: string) => crypto.subtle.digest('SHA-256', bytes(s))
export const hash = async (value: unknown) => encode(await sha(canonical(value)))
export const sign = async (p: Profile, value: string) =>
  encode(await crypto.subtle.sign('HMAC', p.sign, bytes(value)))
const algorithm = { name: 'HMAC', hash: 'SHA-256' }
export const verifier = (key: string) =>
  crypto.subtle.importKey('raw', raw(key), algorithm, false, ['verify'])

export async function createProfile(shift: Shift, grant: string, code: string): Promise<Profile> {
  ensure(
    !mock && env.VITE_ENABLE_OFFLINE && crypto.subtle && /^[a-f0-9]{32}$/.test(code),
    'Check the pairing code and secure browser storage.',
  )
  const device = crypto.randomUUID()
  const key = await crypto.subtle.importKey(
    'raw',
    await sha('sign:' + code + ':' + device),
    algorithm,
    false,
    ['sign'],
  )
  return {
    grant,
    device,
    shift: shift.id,
    operator: shift.operator,
    sign: key,
    count: 0,
    last: 0,
    pairId: crypto.randomUUID(),
  }
}

export async function verified(p: Profile, shift: Shift, value: unknown = p.feed) {
  const f = signed.parse(value)
  ensure(p.verify && (await crypto.subtle.verify('HMAC', p.verify, raw(f.signature), bytes(f.evidence))))
  const grant = permit.parse(JSON.parse(f.evidence))
  ensure(
    !mock &&
      env.VITE_ENABLE_OFFLINE &&
      shift.state === 'open' &&
      grant.grant === p.grant &&
      grant.device === p.device &&
      grant.shift === p.shift &&
      shift.id === p.shift &&
      grant.operator === p.operator &&
      shift.operator === p.operator &&
      canonical(grant.context) === canonical(context(shift)),
  )
  return grant
}
export const journal = (grant: string) => db.journal.where('grant').equals(grant).sortBy('sequence')
export const catalog = (grant: string) => db.allowances.where('grant').equals(grant).sortBy('allowance')
const catalogHash = (items: Item[]) => hash(items.map((item) => allocation.parse(item)))

export async function applyFeed(p: Profile, shift: Shift, value: unknown) {
  const feed = signed.parse(value),
    grant = await verified(p, shift, feed)
  const now = Date.now(),
    server = Date.parse(grant.serverTime)
  ensure(Math.abs(now - server) < 30000, 'Correct the terminal clock and reconnect.')
  await db.transaction('rw', db.grants, db.allowances, db.journal, async () => {
    const current = await db.grants.get(p.grant)
    ensure(current && current.device === p.device && !current.closed && !current.sealId)
    if (current.feed) ensure(server >= Date.parse(JSON.parse(current.feed.evidence).serverTime))
    if (grant.items.length) {
      ensure(!current.cursor || current.cursor === grant.cursor)
      await db.allowances.bulkPut(grant.items.map((row) => ({ ...row, grant: p.grant })))
    }
    const items = await catalog(p.grant)
    ensure((await Dexie.waitFor(catalogHash(items))) === grant.cursor)
    const entries = await journal(p.grant)
    ensure(
      entries.length === current.count && grant.accepted.every((v, i) => v === entries[i]?.fingerprint),
      'Missing journal evidence. Restore the original recovery file.',
    )
    await db.grants.update(p.grant, {
      feed,
      cursor: grant.cursor,
      locked: false,
      last: Math.max(server, current.last),
    })
  })
  return { grant: p.grant, shift, time: now, tick: performance.now(), server }
}

export const units = (value: string) => {
  const [whole, part = ''] = quantity.parse(value).split('.')
  return BigInt(whole + part.padEnd(6, '0'))
}
export function decimal(v: bigint) {
  const s = v.toString().padStart(7, '0')
  return (s.slice(0, -6) + '.' + s.slice(-6)).replace(/0+$/, '').replace(/\.$/, '')
}
export function remaining(item: Item, entries: Entry[]) {
  let left = units(item.allocated)
  for (const e of entries)
    for (const l of e.body.lines) if (l.allowance === item.allowance) left -= units(l.quantity)
  return left
}

export function quote(
  items: Item[],
  entries: Entry[],
  cart: Selection[],
  removed: string[],
  now = Date.now(),
) {
  ensure(
    cart.length > 0 && new Set(cart.map((l) => l.allowance)).size === cart.length,
    'Select distinct allowances.',
  )
  let total = 0n
  const lines = cart.map(({ allowance, quantity }) => {
    const item = items.find((i) => i.allowance === allowance)
    ensure(
      item &&
        !removed.includes(allowance) &&
        (!item.expiry || Date.parse(item.expiry + 'T23:59:59.999+05:30') >= now),
      'This item is no longer eligible.',
    )
    const qty = units(quantity),
      gross = qty * BigInt(item.price)
    ensure(
      qty > 0n &&
        qty <= remaining(item, entries) &&
        qty % 10n ** BigInt(6 - item.scale) === 0n &&
        (!item.serial || qty === 1000000n),
      'Check the remaining quantity, unit precision and serial.',
    )
    ensure(gross > 0n && gross % 1000000n === 0n, 'Total must be exact in whole paise.')
    total += gross / 1000000n
    return { ...snapshot.parse(item), quantity }
  })
  return { total, lines }
}

export async function validate(p: Profile, row: z.infer<typeof evidence>) {
  const { body, proof, fingerprint } = evidence.parse({
    body: row.body,
    proof: row.proof,
    fingerprint: row.fingerprint,
  })
  ensure(
    body.grant === p.grant &&
      body.device === p.device &&
      body.operator === p.operator &&
      body.shift === p.shift &&
      fingerprint === (await hash(body)) &&
      proof === (await sign(p, 'sale:' + canonical(body))),
  )
}
export async function recordSale(
  session: Session,
  cart: Selection[],
  cash: string,
  commandId: string,
  active: () => boolean,
) {
  return db.transaction('rw', db.grants, db.allowances, db.journal, async () => {
    const p = await db.grants.get(session.grant)
    ensure(p && !p.locked && !p.closed && !p.sealId && active(), 'Reconnect as the original cashier.')
    const items = await catalog(p.grant),
      entries = await journal(p.grant)
    const row = await Dexie.waitFor(
      (async () => {
        const g = await verified(p, session.shift),
          elapsed = Math.floor(performance.now() - session.tick),
          now = session.server + elapsed
        ensure(
          elapsed >= 0 &&
            now >= p.last &&
            Math.abs(Date.now() - session.time - elapsed) < 30000 &&
            now >= Date.parse(g.enrolled) &&
            now < Math.min(Date.parse(g.expires), Date.parse(g.issued) + 28800000),
          'Offline authorization expired or terminal clock changed.',
        )
        ensure(entries.length === p.count && (await catalogHash(items)) === g.cursor)
        ensure(entries.length < g.limitCount, 'Offline transaction limit reached.')
        await Promise.all(
          entries.map(async (e, i) => {
            await validate(p, e)
            ensure(
              e.sequence === i + 1 &&
                e.body.sequence === e.sequence &&
                e.id === e.body.commandId &&
                !['rejected', 'conflict', 'review'].includes(e.status),
            )
          }),
        )
        const { total, lines } = quote(items, entries, cart, g.removed, now)
        const tendered = BigInt(amount.parse(cash))
        ensure(tendered >= total && tendered <= 9007199254740991n, 'Enter sufficient cash tendered.')
        ensure(
          entries.reduce((a, e) => a + BigInt(e.body.tender.amount), total) <= BigInt(g.limitPaise),
          'Offline sales exposure limit reached.',
        )
        const body = sale.parse({
          ...owner.parse(g),
          commandId,
          payloadVersion: 1,
          sequence: entries.length + 1,
          created: new Date(now).toISOString(),
          lines,
          tender: { id: crypto.randomUUID(), method: 'Cash', amount: String(total), tendered: cash },
          change: String(tendered - total),
        })
        const entry: Entry = {
          id: commandId,
          grant: p.grant,
          sequence: body.sequence,
          body,
          proof: await sign(p, 'sale:' + canonical(body)),
          fingerprint: await hash(body),
          status: 'pending',
          next: 0,
          attempts: 0,
        }
        return entry
      })(),
    )
    ensure(active())
    // Remaining stock and exposure are projections of this append-only journal.
    await db.journal.add(row)
    await db.grants.update(p.grant, { count: row.sequence, last: Date.parse(row.body.created) })
    return row
  })
}

export function recovery(grant: string, entries: Entry[]) {
  return JSON.stringify(
    bundle.parse({
      version: 1,
      grant,
      entries: entries.map(({ body, proof, fingerprint }) => ({ body, proof, fingerprint })),
    }),
  )
}
export async function restore(
  p: Profile,
  shift: Shift,
  json: string,
  authorize: (fingerprints: string[]) => Promise<void>,
) {
  ensure(json.length <= 25000000)
  const data = bundle.parse(JSON.parse(json))
  ensure(data.grant === p.grant)
  const g = await verified(p, shift)
  await Promise.all(
    data.entries.map(async (e, i) => {
      ensure(
        e.body.sequence === i + 1 &&
          e.body.installation === g.installation &&
          canonical(e.body.context) === canonical(g.context),
      )
      await validate(p, e)
    }),
  )
  await authorize(data.entries.map((row) => row.fingerprint))
  return db.transaction('rw', db.grants, db.journal, async () => {
    const current = await db.grants.get(p.grant)
    ensure(
      current && !current.closed && current.count === data.entries.length,
      'Restore a complete export matching this profile.',
    )
    let count = 0
    for (const row of data.entries) {
      const { commandId: id, grant, sequence } = row.body
      const prior = await db.journal.get(id)
      if (prior) {
        ensure(prior.fingerprint === row.fingerprint)
        continue
      }
      await db.journal.add({ ...row, id, grant, sequence, attempts: 0, status: 'uncertain', next: 0 })
      count++
    }
    return count
  })
}
