import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { performance } from 'node:perf_hooks'
import { cpus, platform, arch } from 'node:os'
const server = await createServer({
  server: { host: '127.0.0.1', port: 5196, strictPort: true },
  logLevel: 'error',
})
let browser
const result = { node: process.version, platform: platform() + ' ' + arch(), cpu: cpus()[0].model }
try {
  await server.listen()
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' })
  result.browser = browser.version()
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } })
  const cdp = await p.context().newCDPSession(p)
  p.on('pageerror', (e) => console.error(e.message))
  p.setDefaultTimeout(20000)
  const frame = () =>
    p.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
    )
  const time = async (name, fn) => {
    const start = performance.now()
    await fn()
    await frame()
    result[name] = Math.round((performance.now() - start) * 10) / 10
  }
  await time('loginShell', async () => {
    await p.goto('http://127.0.0.1:5196/')
    await p.getByLabel('Fill demo credentials').waitFor()
  })
  await p.getByLabel('Fill demo credentials').selectOption('admin@easy.test')
  await time('seedLoginDashboard', async () => {
    await p.getByRole('button', { name: 'Sign in' }).click()
    await p.getByText('Recent transactions', { exact: false }).first().waitFor()
  })
  const data = await p.evaluate(async () => {
    const { query } = await import('/src/app/providers.tsx')
    const { db } = await import('/src/offline/database.ts')
    const { seed } = await import('/src/mocks/fixtures/workspace.ts')
    const { workspace } = await import('/src/api/contracts.ts')
    const { scanProduct } = await import('/src/features/pos/scanner.ts')
    const d = seed(),
      list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
    d.warehouses.push({ ...d.warehouses[0], id: 'w2', name: 'West', branch: 'b2' })
    d.products = list(10000, (i) => ({
      ...d.products[0],
      id: 'p' + i,
      sku: 'ITEM' + i,
      name: 'Product ' + i,
      barcode: 'CODE' + i,
    }))
    d.customers = list(5000, (i) => ({ ...d.customers[0], id: 'c' + i, name: 'Customer ' + i }))
    d.suppliers = list(1000, (i) => ({ ...d.suppliers[0], id: 'sup' + i, name: 'Supplier ' + i }))
    d.stock = [...d.branches, ...d.warehouses].flatMap((s) =>
      d.products.map((p) => ({
        ...d.stock[0],
        id: s.id + ':' + p.id,
        product: p.id,
        location: s.id,
        qty: '40',
      })),
    )
    d.sales = list(50000, (i) => {
      const r = d.sales[i % d.sales.length],
        p = d.products[i % 10000]
      return {
        ...r,
        id: 's' + i,
        name: 'Receipt ' + i,
        customer: 'c' + (i % 5000),
        lines: JSON.stringify([{ ...JSON.parse(r.lines)[0], product: p.id, name: p.name }]),
      }
    })
    d.payments = d.sales.map((r) => ({
      ...d.payments[0],
      id: 'pay' + r.id,
      document: r.id,
      name: r.name,
      location: r.location,
      date: r.date,
      amount: r.amount,
      customer: r.customer,
    }))
    d.movements = d.sales.map((s, i) => ({
      id: 'movement' + i,
      product: 'p' + (i % 10000),
      location: s.location,
      date: s.date,
      ref: s.id,
      name: 'Sale',
      qty: '40',
      delta: '-1',
    }))
    let start = performance.now()
    const checked = workspace(d)
    const parseMs = performance.now() - start
    start = performance.now()
    await db.products.bulkPut(d.products)
    const bulkMs = performance.now() - start
    start = performance.now()
    for (let i = 0; i < 100; i++) {
      const r = await db.products
        .where('barcode')
        .equals('CODE' + (9999 - i))
        .first()
      if (r?.id !== 'p' + (9999 - i)) throw Error('Index mismatch')
    }
    const indexed100 = performance.now() - start
    start = performance.now()
    for (let i = 0; i < 100; i++)
      if (scanProduct(d.products, 'CODE' + (9999 - i)).id !== 'p' + (9999 - i))
        throw Error('Scan mismatch')
    const scanner100 = performance.now() - start
    window.inject = () => query.setQueryData(['workspace', 'u0'], checked)
    return { parseMs, bulkMs, indexed100, scanner100 }
  })
  Object.assign(result, data)
  await time('largeDashboard', async () => {
    await p.evaluate(() => {
      window.inject()
      delete window.inject
    })
    await p.getByText('Receipt 0', { exact: true }).first().waitFor()
  })
  async function navigate(name) {
    await p.getByRole('link', { name, exact: true }).first().click()
  }
  const row = (name) => p.getByRole('cell', { name, exact: true }).first().waitFor()
  await time('products', async () => {
    await navigate('Products')
    await row('ITEM0')
  })
  await time('productFilter', async () => {
    await p.getByLabel('Search Products', { exact: true }).fill('ITEM9999')
    await row('ITEM9999')
  })
  await time('sales', async () => {
    await navigate('Sales')
    await row('Receipt 0')
  })
  await time('pageTwo', async () => {
    await p.getByLabel('Next page').click()
    await row('Receipt 10')
  })
  await time('salesFilter', async () => {
    await p.getByLabel('Search Sales', { exact: true }).fill('Receipt 49999')
    await row('Receipt 49999')
  })
  await time('inventory', async () => {
    await navigate('Inventory')
    await row('Product 0')
  })
  await time('movements', async () => {
    await p.getByRole('button', { name: 'Movements', exact: true }).click()
    await row('Sale')
  })
  await time('pos', async () => {
    await navigate('Point of sale')
    await p.locator('.tiles button').first().waitFor()
  })
  const input = p.getByLabel('Scan barcode')
  await time('posSearch', async () => {
    await input.fill('CODE9999')
    await p.locator('.tiles').getByText('Product 9999', { exact: true }).waitFor()
  })
  await time('scanToCart', async () => {
    await input.press('Enter')
    await p.getByLabel('Remove item').waitFor()
  })
  await time('increase', async () => {
    await p.getByLabel('Increase').click()
    await p.locator('#basket').getByText(/1,390/).first().waitFor()
  })
  result.heapMiB = Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576)
} finally {
  console.log(JSON.stringify(result, null, 2))
  await browser?.close()
  await server.close()
}
