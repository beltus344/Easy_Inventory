import { isAxiosError } from 'axios'
import { z } from 'zod'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import { context, type Shift } from '@/api/register'
import { mock } from '@/config'
import { useSession } from '@/stores/session'
import { db } from '../database'
import {
  applyFeed,
  canonical,
  createProfile,
  ensure,
  journal,
  sign,
  validate,
  verifier,
  type Entry,
  type Profile,
} from '../pilot'

const id = z.uuid(),
  text = z.string()
export const status = z.object({
  grant: id.nullable(),
  device: id.nullable().optional(),
  state: z.enum(['none', 'pairing', 'active', 'expired', 'revoked', 'sealed', 'released']),
  version: z.int().optional(),
  expires: text.optional(),
  lastSync: text.nullable().optional(),
  reviews: z.array(z.object({ reason: text, action: text, at: text })).default([]),
  allowances: z
    .array(
      z.object({
        allowance: id,
        sku: text,
        batch: text.nullable(),
        serial: text.nullable(),
        allocated: text,
        remaining: text,
        consumed: text,
      }),
    )
    .default([]),
  submissions: z
    .array(
      z.object({
        id,
        sequence: z.int(),
        amount: text,
        state: text,
        detail: text,
        lines: z.array(z.object({ sku: text, quantity: text })),
      }),
    )
    .default([]),
  manifest: z
    .object({ fingerprints: z.array(text), total: text })
    .nullable()
    .optional(),
})
export const stock = z.array(
  z.object({
    balance: id,
    version: z.int(),
    available: text,
    sku: text,
    unit: text,
    batch: text,
    serial: text,
  }),
)
const saved = z.object({
  status: z.literal('saved'),
  commandId: id,
  resourceId: id,
  auditId: id,
  postedAt: text,
  pairing: text.optional(),
  verificationKey: text.optional(),
})
const acknowledgement = saved.extend({ grant: id, amount: text, sequence: z.int(), fingerprint: text })
export function active(shift: Shift) {
  return !mock && useSession.getState().user?.id === shift.operator
}
export async function command(
  path: string,
  shift: Shift,
  values: object,
  key: string = crypto.randomUUID(),
) {
  ensure(!mock)
  const { data } = await foundation.post(
    path + '/',
    { commandId: key, shift: shift.id, context: context(shift), ...values },
    { headers: { 'Idempotency-Key': key } },
  )
  const result = saved.parse(data)
  ensure(key === result.commandId)
  return result
}
export async function statusOf(shift: Shift) {
  ensure(!mock)
  return status.parse(
    (await foundation.get('offline/status/', { params: { shift: shift.id }, timeout: 4000 })).data,
  )
}
export async function pair(shift: Shift, grant: string, code: string) {
  ensure(active(shift))
  const profile = await createProfile(shift, grant, code)
  // Write the keys first. If the reply is lost, the original device can still prove possession.
  await db.transaction('rw', db.grants, async () => {
    const prior = await db.grants.get(grant)
    ensure(!prior, 'Use the existing pairing or ask a supervisor to revoke it.')
    await db.grants.add(profile)
  })
  try {
    return await confirmPair(shift, profile)
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 403) {
      await db.transaction('rw', db.grants, async () => {
        const prior = await db.grants.get(grant)
        if (prior?.device === profile.device && !prior.feed && !prior.count)
          await db.grants.delete(grant)
      })
    }
    throw e
  }
}
export async function confirmPair(shift: Shift, p: Profile) {
  ensure(active(shift) && p.operator === shift.operator && p.shift === shift.id)
  const result = await command(
    'offline/enroll',
    shift,
    { grant: p.grant, device: p.device, proof: await sign(p, 'pair:' + p.grant) },
    p.pairId,
  )
  ensure(result.resourceId === p.grant && result.verificationKey)
  const verify = await verifier(result.verificationKey)
  ensure((await db.grants.update(p.grant, { verify })) === 1)
  return refresh(shift, { ...p, verify })
}
export async function authorizeRecovery(shift: Shift, p: Profile, fingerprints: string[]) {
  ensure(active(shift))
  const proof = await sign(p, 'recover:' + p.grant + ':' + canonical(fingerprints))
  const result = await command('offline/recovery', shift, { grant: p.grant, proof, fingerprints })
  ensure(result.resourceId === p.grant && active(shift))
}
export async function refresh(shift: Shift, p: Profile): Promise<import('../pilot').Session> {
  if (!p.verify) return confirmPair(shift, p)
  ensure(active(shift) && p.operator === shift.operator && p.shift === shift.id)
  const { data } = await foundation.get('offline/catalog/', {
    params: { shift: shift.id, cursor: p.cursor },
    headers: { 'X-Device-Proof': await sign(p, 'catalog:' + p.grant) },
  })
  ensure(active(shift))
  return applyFeed(p, shift, data)
}
export function matchAck(entry: Entry, value: unknown) {
  const ack = acknowledgement.parse(value)
  ensure(
    ack.grant === entry.grant &&
      ack.commandId === entry.id &&
      ack.resourceId === entry.id &&
      ack.sequence === entry.sequence &&
      ack.fingerprint === entry.fingerprint &&
      ack.amount === entry.body.tender.amount,
  )
  return {
    commandId: entry.id,
    auditId: ack.auditId,
    postedAt: ack.postedAt,
    fingerprint: ack.fingerprint,
  }
}
async function deliver(row: Entry) {
  if (row.attempts || row.status !== 'pending') {
    try {
      return (await foundation.get('sync/' + row.id + '/')).data
    } catch (e) {
      if (!isAxiosError(e) || e.response?.status !== 404) throw e
    }
  }
  return (
    await foundation.post(
      'sync/',
      { ...row.body, proof: row.proof },
      { headers: { 'Idempotency-Key': row.id } },
    )
  ).data
}

export function failure(e: unknown, attempts: number): Pick<Entry, 'status' | 'detail' | 'next'> {
  const code = isAxiosError(e) ? e.response?.status : undefined
  const retry =
    Date.now() + Math.min(300000, 2000 * 2 ** Math.min(attempts, 8)) * (0.75 + Math.random() / 4)
  const status: Entry['status'] =
    code === 409 || code === 412
      ? 'conflict'
      : !isAxiosError(e) || code === 401 || code === 403
        ? 'review'
        : code && code < 500 && ![408, 429].includes(code)
          ? 'rejected'
          : code
            ? 'retry'
            : 'uncertain'
  return { status, next: Math.round(retry), detail: message(e) }
}

export async function synchronize(shift: Shift, grant: string, manual = false) {
  ensure(
    active(shift) && navigator.locks,
    'Synchronization requires the signed-in cashier and browser locks.',
  )
  return navigator.locks.request('pos:' + grant, { ifAvailable: true }, async (lock) => {
    if (!lock) return 0
    const p = await db.grants.get(grant)
    ensure(p && p.operator === shift.operator && p.shift === shift.id)
    let count = 0
    for (const row of await journal(grant)) {
      if (row.status === 'accepted') continue
      if (
        !active(shift) ||
        count >= 10 ||
        ['conflict', 'rejected'].includes(row.status) ||
        (!manual && (row.status === 'review' || row.next > Date.now()))
      )
        break
      const attempts = row.attempts + 1
      ensure((await db.journal.update(row.id, { status: 'syncing', attempts })) === 1)
      try {
        await validate(p, row)
        ensure(row.body.commandId === row.id && row.body.sequence === row.sequence)
        const ack = matchAck(row, await deliver(row))
        ensure((await db.journal.update(row.id, { status: 'accepted', ack, detail: '', next: 0 })) === 1)
      } catch (e) {
        await db.journal.update(row.id, failure(e, attempts))
        break
      }
      count++
      try {
        const ack = await command('pos/resolve', shift, {
          outcome: 'saved',
          cartId: row.id,
          checkoutId: row.id,
        })
        ensure(ack.resourceId === row.id)
      } catch {
        // Existing checkout recovery will confirm a lost drawer resolution.
        break
      }
    }
    return count
  })
}

export async function seal(shift: Shift, grant: string) {
  ensure(active(shift))
  const { p, entries, key } = await db.transaction('rw', db.grants, db.journal, async () => {
    const p = await db.grants.get(grant),
      entries = await journal(grant)
    ensure(
      p &&
        p.operator === shift.operator &&
        p.shift === shift.id &&
        entries.length === p.count &&
        entries.every((e) => e.status === 'accepted' && e.ack?.fingerprint === e.fingerprint),
      'Confirm every transaction before sealing.',
    )
    const key = p.sealId ?? crypto.randomUUID()
    await db.grants.update(grant, { sealId: key, locked: true })
    return { p, entries, key }
  })
  await Promise.all(entries.map((row) => validate(p, row)))
  const manifest = {
    fingerprints: entries.map((e) => e.fingerprint),
    total: String(entries.reduce((a, e) => a + BigInt(e.body.tender.amount), 0n)),
  }
  return command(
    'offline/seal',
    shift,
    { grant, ...manifest, proof: await sign(p, 'seal:' + grant + ':' + canonical(manifest)) },
    key,
  )
}
