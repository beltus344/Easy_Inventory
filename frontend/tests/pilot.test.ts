import 'fake-indexeddb/auto'
import { createHmac, randomBytes } from 'node:crypto'
import { it, beforeEach, expect, vi } from 'vitest'
import { db, InventoryDatabase } from '@/offline/database'
import { context, type Shift } from '@/api/register'
import {
  applyFeed,
  canonical,
  catalog,
  createProfile,
  decimal,
  hash,
  journal,
  quote,
  recordSale,
  recovery,
  remaining,
  restore,
  verifier,
  type Session,
} from '@/offline/pilot'
import { failure, matchAck } from '@/offline/sync/pilot'
import { unfinishedWork } from '@/offline/update'
import { AxiosError } from 'axios'

vi.mock('@/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/config')>()),
  mock: false,
}))
const uuid = () => crypto.randomUUID()
const shift = {
  operator: uuid(),
  id: uuid(),
  state: 'open',
  terminal: uuid(),
  site: uuid(),
  branch: uuid(),
} as Shift
const grant = uuid(),
  allowance = uuid(),
  key = randomBytes(32)
const lines = [{ allowance, quantity: '1' }]
const entry = (s: Session) => recordSale(s, lines, '500', uuid(), () => true)
const approve = async () => {}
beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function setup(changes: object = {}, allocated = '100', size = 1) {
  const profile = await createProfile(shift, grant, randomBytes(16).toString('hex'))
  profile.verify = await verifier(key.toString('hex'))
  await db.grants.add(profile)
  const items = [
    {
      allowance,
      product: uuid(),
      sku: 'S-01',
      name: 'Rice',
      variant: '',
      version: 1,
      unit: 'kg',
      price: '400',
      serial: null,
      batch: null,
      expiry: null,
      digest: await hash('fixture'),
      allocated,
      balance: uuid(),
      scale: 6,
      nonTaxable: true,
      active: true,
      mrp: null,
      barcodes: ['001234'],
      conversions: [],
    },
  ]
  for (let i = 1; i < size; i++) {
    items.push({
      ...items[0],
      allowance: uuid(),
      balance: uuid(),
      product: uuid(),
      sku: 'CODE-' + i,
      name: 'Item ' + i,
      barcodes: [String(100000 + i)],
    })
  }
  items.sort((a, b) => a.allowance.localeCompare(b.allowance))
  const now = Date.now()
  const feed = {
    items,
    shift: shift.id,
    operator: shift.operator,
    installation: uuid(),
    grant,
    device: profile.device,
    context: context(shift),
    serverTime: new Date(now).toISOString(),
    issued: new Date(now - 2000).toISOString(),
    enrolled: new Date(now - 1000).toISOString(),
    expires: new Date(now + 200000).toISOString(),
    version: 1,
    action: 'cash',
    limitCount: 100,
    limitPaise: 2500000,
    cursor: await hash(items),
    removed: [],
    accepted: [],
    ...changes,
  }
  const sign = (v: unknown) => {
    const evidence = canonical(v)
    return { evidence, signature: createHmac('sha256', key).update(evidence).digest('hex') }
  }
  const start = performance.now()
  const session = await applyFeed(profile, shift, sign(feed))
  const elapsed = performance.now() - start
  const p = (await db.grants.get(grant))!
  return { session, p, feed, sign, elapsed }
}

it('upgrades a pending v2 queue without merging mock history with connected evidence', async () => {
  const name = uuid(),
    old = new InventoryDatabase(name, 2)
  await old.open()
  const original = {
    id: uuid(),
    operator: uuid(),
    installation: uuid(),
    terminal: uuid(),
    shift: uuid(),
    attempts: 3,
    status: 'failed',
    next: 120,
    until: 151,
  }
  await old.table('syncQueue').add(original)
  const stores = old.tables.map((t) => t.name)
  expect(stores).toHaveLength(15)
  old.close()
  const interrupted = new InventoryDatabase(name)
  interrupted.version(3).upgrade(() => {
    throw Error('simulated interruption')
  })
  await expect(interrupted.open()).rejects.toThrow()
  interrupted.close()
  await old.open()
  expect(await old.syncQueue.get(original.id)).toEqual(original)
  old.close()
  const current = new InventoryDatabase(name)
  await current.open()
  expect(current.verno).toBe(3)
  expect(current.tables.map((t) => t.name)).toEqual(expect.arrayContaining(stores))
  expect(await current.syncQueue.get(original.id)).toEqual(original)
  expect(await current.journal.count()).toBe(0)
  await current.delete()
})
it('serializes competing checkouts and defers updates for an outstanding grant', async () => {
  const { session } = await setup({}, '1')
  expect(await unfinishedWork()).toBe(true)
  const results = await Promise.allSettled([entry(session), entry(session)])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  const rows = await journal(grant)
  expect(rows[0].body.change).toBe('100')
  expect(decimal(remaining((await catalog(grant))[0], rows))).toBe('0')
})
it('rolls back the journal when storage fails during grant update', async () => {
  const { session } = await setup()
  const update = vi
    .spyOn(db.grants, 'update')
    .mockRejectedValueOnce(new DOMException('Quota', 'QuotaExceededError'))
  await expect(entry(session)).rejects.toThrow()
  update.mockRestore()
  expect(await journal(grant)).toHaveLength(0)
  expect((await entry(session)).sequence).toBe(1)
})
it('rejects stale prices, catalog corruption, a forged feed and a changed identity', async () => {
  const { session, p, feed, sign } = await setup()
  expect(p.sign.extractable).toBe(false)
  expect(p.verify?.usages).toEqual(['verify'])
  await expect(applyFeed(p, shift, { ...sign(feed), signature: '0'.repeat(64) })).rejects.toThrow()
  await expect(applyFeed(p, { ...shift, operator: uuid() }, sign(feed))).rejects.toThrow()
  const row = await entry(session)
  await applyFeed(p, shift, sign({ ...feed, items: [], removed: [allowance] }))
  await expect(entry(session)).rejects.toThrow()
  expect((await journal(grant))[0].body).toEqual(row.body)
  await db.allowances.update(allowance, { price: '1' })
  await expect(entry(session)).rejects.toThrow()
})
it('preserves the exposure cap across acknowledgment and reopen', async () => {
  const { session, p, feed, sign } = await setup({ limitPaise: 400 })
  const row = await entry(session)
  await db.journal.update(row.id, { status: 'accepted' })
  db.close()
  await db.open()
  const next = await applyFeed(
    p,
    shift,
    sign({ ...feed, items: [], accepted: [row.fingerprint], serverTime: new Date().toISOString() }),
  )
  await expect(entry(next)).rejects.toThrow(/exposure/)
})
it('blocks clock rollback, expired grants and unavailable operators', async () => {
  const { session } = await setup({ expires: new Date(Date.now() - 1000).toISOString() })
  await expect(entry(session)).rejects.toThrow(/expired/)
  await expect(entry({ ...session, time: session.time - 60000 })).rejects.toThrow()
  await expect(recordSale(session, lines, '500', uuid(), () => false)).rejects.toThrow()
})
it('protects exact whole paise, expiry and serial requirements', async () => {
  await setup()
  const item = (await catalog(grant))[0]
  const calc = (quantity: string) => quote([item], [], [{ allowance, quantity }], [])
  expect(calc('0.125').total).toBe(50n)
  expect(() => calc('0.000001')).toThrow()
  expect(() => calc('0.0000001')).toThrow()
  item.serial = 'SERIAL'
  expect(() => calc('0.5')).toThrow()
  item.expiry = '2001-01-01'
  expect(() => calc('1')).toThrow()
})
it('rejects a mismatched acknowledgment and retains permanent conflicts', async () => {
  const { session } = await setup()
  const row = await entry(session)
  const ack = {
    commandId: row.id,
    resourceId: row.id,
    grant,
    amount: '400',
    sequence: 1,
    fingerprint: row.fingerprint,
    postedAt: new Date().toISOString(),
    auditId: uuid(),
    status: 'saved',
  }
  expect(matchAck(row, ack).commandId).toBe(row.id)
  for (const change of [
    { resourceId: uuid() },
    { fingerprint: 'bad' },
    { sequence: 2 },
    { grant: uuid() },
    { amount: '401' },
  ])
    expect(() => matchAck(row, { ...ack, ...change })).toThrow()
  const err = new AxiosError()
  expect(failure(err, 3).status).toBe('uncertain')
  Object.assign(err, { response: { status: 409 } })
  expect(failure(err, 3).status).toBe('conflict')
})
it('measures the 100-entry pilot limit and restores only the intact owned journal', async () => {
  const { session, p } = await setup()
  const started = performance.now()
  for (let i = 0; i < 100; i++) await entry(session)
  const local = performance.now()
  await expect(entry(session)).rejects.toThrow(/transaction limit/)
  const rows = await journal(grant),
    json = recovery(grant, rows)
  expect(json).not.toMatch(/pairId|verificationKey|password|cookie/)
  await expect(restore(p, shift, json.replace('Rice', 'Milk'), approve)).rejects.toThrow()
  await expect(restore(p, { ...shift, site: uuid() }, json, approve)).rejects.toThrow()
  await db.journal.bulkDelete(rows.map((v) => v.id))
  const begin = performance.now()
  expect(await restore(p, shift, json, approve)).toBe(100)
  console.log(
    '100 sales ms',
    Math.round(local - started),
    'restore ms',
    Math.round(performance.now() - begin),
  )
  expect(await restore(p, shift, json, approve)).toBe(0)
  expect((await journal(grant)).map((r) => r.id)).toEqual(rows.map((r) => r.id))
}, 20000)

it('handles a full grant catalog, exact barcode and an interrupted refresh', async () => {
  const { session, p, feed, sign, elapsed } = await setup({}, '2', 100)
  const start = performance.now()
  const found = (await catalog(grant)).filter((item) => item.name.includes('Item 99'))
  const queried = performance.now()
  const barcode = await db.allowances
    .where('barcodes')
    .equals('100099')
    .and((item) => item.grant === grant)
    .toArray()
  const scanned = performance.now()
  expect(barcode).toEqual(found)
  expect(found).toHaveLength(1)
  await expect(
    applyFeed(
      p,
      shift,
      sign({ ...feed, items: feed.items.slice(1), cursor: await hash(feed.items.slice(1)) }),
    ),
  ).rejects.toThrow()
  expect(await catalog(grant)).toHaveLength(100)
  const before = performance.now()
  const row = await entry(session)
  const local = performance.now()
  expect(row.sequence).toBe(1)
  console.log(
    '100 items import/search/barcode/sale ms',
    ...[elapsed, queried - start, scanned - queried, local - before].map((v) => v.toFixed(2)),
  )
  await db.grants.update(grant, { locked: true })
  await expect(entry(session)).rejects.toThrow(/Reconnect/)
})
