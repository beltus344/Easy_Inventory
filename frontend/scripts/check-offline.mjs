import assert from 'node:assert/strict'
import { readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'

const [target, dir] = process.argv.slice(2)
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(target))
const { password, code } = JSON.parse(readFileSync(0, 'utf8'))
const outDir = join(dir, 'dist')
const options = { logLevel: 'error', build: { outDir, emptyOutDir: false } }
await build(options)
const server = await preview({
  ...options,
  preview: { host: '127.0.0.1', port: 0, proxy: { '^/api/v[12]/': { target } } },
})
const origin = server.resolvedUrls.local[0]
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
const contexts = []
async function profile(name) {
  const ctx = await chromium.launchPersistentContext(join(dir, name), {
    channel: process.env.PW_CHANNEL || 'chrome',
    headless: true,
    baseURL: origin,
  })
  contexts.push(ctx)
  ctx.setDefaultTimeout(14000)
  return ctx.pages()[0]
}
async function login(p, who) {
  await p.goto('/login')
  await p.getByLabel('Email address', { exact: true }).fill(who + '@example.invalid')
  await p.getByLabel('Password', { exact: true }).fill(password)
  await click(p, 'Sign in')
  await p.waitForURL((url) => !url.pathname.includes('login'))
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
}
async function till(p, pairing) {
  await p.goto('/pos')
  await click(p, 'Offline register')
  if (pairing) {
    await p.getByLabel('One-time pairing code').fill(pairing)
    await click(p, 'Pair this browser')
  }
  await p.getByLabel('Offline product or barcode').waitFor()
}
async function prepare(p) {
  await click(p, 'Check and synchronize')
  await p.getByText(/Disconnected cash checkout available/).waitFor()
  const selector = p.getByLabel('Offline product or barcode')
  await selector.fill('001234')
  await expect(selector).toHaveValue('001234')
  await selector.press('Enter')
  await expect(p.getByLabel(/Base quantity/)).toHaveValue('1')
  await p.getByLabel('Cash tendered offline').fill('5')
  await expect(button(p, 'Record provisional sale')).toBeEnabled()
}
async function record(p) {
  await click(p, 'Record provisional sale')
  await p.getByRole('heading', { name: 'Provisional receipt' }).waitFor()
  await expect(p.getByText(/Locally recorded · pending/)).toBeVisible()
  await p.keyboard.press('Escape')
}
async function rows(p) {
  return p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('EasyInventoryDB')
        request.onsuccess = () => {
          const db = request.result
          const items = db.transaction('journal').objectStore('journal').getAll()
          items.onsuccess = () => {
            resolve(items.result.map((row) => ({ id: row.id, status: row.status })))
            db.close()
          }
          items.onerror = () => reject(items.error)
        }
        request.onerror = () => reject(request.error)
      }),
  )
}
try {
  const manager = await profile('second')
  await login(manager, 'second')
  await manager.goto('/sales')
  await click(manager, 'Shifts')
  await click(manager, 'Offline control')
  await manager.getByLabel(/Reserve POS01/).fill('1')
  await manager.getByLabel('Review reason').fill('Planned outage')
  await click(manager, 'Issue offline grant')
  const pairing = await manager.getByTestId('pair-code').innerText()
  const owner = await profile('first')
  await login(owner, 'owner')
  await till(owner, pairing)
  await till(manager, code)
  const tab = await owner.context().newPage()
  await till(tab)
  await Promise.all([owner.context().setOffline(true), manager.context().setOffline(true)])
  for (const page of [owner, tab, manager]) {
    await page.bringToFront()
    await prepare(page)
  }
  // Abort the first write inside a real IndexedDB transaction.
  await manager.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'journal') {
        IDBObjectStore.prototype.add = add
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      return add.apply(this, args)
    }
  })
  await click(manager, 'Record provisional sale')
  await manager
    .getByText(/Storage is full/)
    .first()
    .waitFor()
  assert.deepEqual(await rows(manager), [])
  const start = performance.now()
  await Promise.all([
    record(manager),
    ...[owner, tab].map((page) => button(page, 'Record provisional sale').evaluate((el) => el.click())),
  ])
  await expect.poll(async () => (await rows(owner)).length).toBe(1)
  console.log('Concurrent disconnected checkouts including UI ms', Math.round(performance.now() - start))
  assert.deepEqual(await rows(tab), await rows(owner))
  const original = (await rows(owner))[0]
  assert.equal(original.status, 'pending')
  await expect.poll(async () => (await rows(tab)).length).toBe(1)
  await tab.close()
  await owner.bringToFront()
  await owner.keyboard.press('Escape')
  const downloaded = owner.waitForEvent('download')
  await click(owner, 'Export recovery file')
  const path = await (await downloaded).path()
  const contents = readFileSync(path, 'utf8')
  assert(
    !contents.includes(pairing) && !contents.includes(password) && !contents.includes('verificationKey'),
  )
  // Restart the same browser profile with unsent cash.
  await owner.context().close()
  const restarted = await profile('first')
  await restarted.context().setOffline(true)
  await restarted.goto('/pos')
  await restarted.getByText(/Session service unavailable/).waitFor()
  assert.deepEqual(await rows(restarted), [original])
  await restarted.context().setOffline(false)
  let posts = 0
  await restarted.route('**/api/v2/sync/', async (route) => {
    posts++
    const reply = await route.fetch()
    assert.equal(reply.status(), 200)
    await route.abort('failed')
  })
  const startRetry = performance.now()
  await login(restarted, 'owner')
  await till(restarted)
  await expect.poll(async () => (await rows(restarted))[0].status, { timeout: 12000 }).toBe('uncertain')
  await restarted.reload()
  await click(restarted, 'Offline register')
  await click(restarted, 'Check and synchronize')
  await expect.poll(async () => (await rows(restarted))[0].status, { timeout: 12000 }).toBe('accepted')
  console.log(
    'Login, queue submission, lost reply, reload and outcome lookup ms',
    Math.round(performance.now() - startRetry),
  )
  assert.equal(posts, 1)
  assert.equal((await rows(restarted))[0].id, original.id)
  await expect(button(restarted, 'Check and synchronize')).toBeEnabled({ timeout: 12000 })
  const authorized = restarted.waitForResponse((r) => r.url().endsWith('/offline/recovery/'))
  await restarted
    .getByLabel('Restore signed journal')
    .setInputFiles({ name: 'journal.json', mimeType: 'application/json', buffer: Buffer.from(contents) })
  assert.equal((await authorized).status(), 200)
  await expect(restarted.locator('[data-sonner-toast]').last()).toContainText('0 transactions restored')
  await click(restarted, 'Server receipt')
  await restarted.getByRole('heading', { name: 'Internal receipt', exact: true }).waitFor()
  await restarted.keyboard.press('Escape')
  await click(restarted, 'End offline sales and seal manifest')
  await restarted.getByText(/sealed · 0 pending/).waitFor()
  // Force a real waiting worker on the isolated build while the second profile has pending cash.
  const pending = await rows(manager)
  await manager.context().route('**/api/v2/sync/**', (route) => route.abort())
  await manager.context().setOffline(false)
  appendFileSync(join(outDir, 'sw.js'), '\n// test update\n')
  await manager.evaluate(async () => {
    const r = await navigator.serviceWorker.ready
    await r.update()
  })
  await expect
    .poll(() => manager.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), {
      timeout: 20000,
    })
    .toBe(true)
  await manager.goto('/dashboard')
  await button(manager, 'Sign out').waitFor()
  await expect(manager.getByText('Update available')).toHaveCount(0)
  assert(await manager.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting))
  await manager.goto('/sales')
  await click(manager, 'Shifts')
  assert.equal((await rows(manager))[0].id, pending[0].id)
  await click(manager, 'Offline control')
  await manager.getByLabel('Review reason').fill('Matched drawer and goods')
  await click(manager, 'Verify and release stock')
  await manager.getByText(/Authorization · released/).waitFor()
  await manager.context().unroute('**/api/v2/sync/**')
  await till(manager)
  await click(manager, 'Check and synchronize')
  await expect.poll(async () => (await rows(manager))[0].status, { timeout: 15000 }).toBe('accepted')
  assert.equal((await rows(manager))[0].id, pending[0].id)
  const cached = await manager.evaluate(async () =>
    (
      await Promise.all(
        (await caches.keys()).map(async (name) =>
          (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
        ),
      )
    ).flat(),
  )
  assert(cached.length > 0 && !cached.some((url) => url.startsWith('/api/')))
  console.log('Verified two Chromium profiles, two tabs, interrupted delivery and waiting worker')
} finally {
  await Promise.all(contexts.map((c) => c.close()))
  await server.close()
}
