import { test, expect, type Page } from '@playwright/test'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function login(p: Page, account = 'admin') {
  await p.goto('/')
  await p.getByLabel('Fill demo credentials').selectOption(account + '@easy.test')
  await button(p, 'Sign in').click()
  await p.locator('main.content h1').first().waitFor()
}
async function capture(p: Page, name: string) {
  if (process.env.PHASE12_SCREENSHOTS === '1') {
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: 'docs/phase-12/screenshots/' + name + '.png', animations: 'disabled' })
  }
}
test('private setup creates linked sites once and retains existing data', async ({ page: p }) => {
  await login(p)
  await p.getByText('Set up business').click()
  const f = p.getByRole('dialog')
  const fill = async (label: string, value: string) => f.getByLabel(label, { exact: true }).fill(value)
  const save = async () => f.getByRole('button', { name: 'Save' }).click()
  await fill('Legal business name', 'Demo Retail Limited')
  await fill('Display name', 'Demo Retail')
  await fill('Business phone', '9123456789')
  await fill('Business email', 'office@example.invalid')
  await fill('Address', 'Market Street')
  await capture(p, 'setup')
  await save()
  await f.getByLabel('GST registration').selectOption('Unregistered')
  await fill('Financial year starts', '2026-04-01')
  await save()
  await fill('New branch name', 'North shop')
  await fill('City', 'Bengaluru')
  await fill('New warehouse name', 'North depot')
  await fill('POS terminal name', 'Till 7')
  await save()
  await expect(f.getByText('Documents and payment')).toBeVisible()
  await save()
  await fill('Proposed owner', 'Test Owner')
  await fill('Owner email', 'owner@example.invalid')
  await save()
  await button(p, 'Complete mock setup').click()
  await expect(p.getByText(/Mock setup complete/)).toBeVisible()
  await p.reload()
  await expect(p.getByText(/Mock setup complete/)).toBeVisible()
  await expect(button(p, 'Set up business')).toHaveCount(0)
  await p.goto('/warehouses')
  await expect(p.getByRole('row').filter({ hasText: 'North depot' })).toContainText('North shop')
  await expect(p.getByRole('row').filter({ hasText: 'Central warehouse' })).toBeVisible()
})
test('CSV blocks bad batches, imports stock, exports and previews bulk Code 39', async ({ page: p }) => {
  await login(p)
  await p.goto('/products')
  await button(p, 'Import CSV').click()
  const f = p.getByRole('dialog'),
    csv = f.getByLabel('CSV rows')
  const download = p.waitForEvent('download')
  await button(p, 'Download template').click()
  expect((await download).suggestedFilename()).toBe('product-template.csv')
  const first = (await csv.inputValue()) + 'Lemon tea,LT,49.99,21,5,TEA1,4'
  await csv.fill(first + '\nOther,LT,40,19,5,TEA2,5')
  await button(p, 'Preview rows').click()
  await expect(f.getByText(/Row 3/)).toContainText('unique SKU')
  await expect(button(p, 'Confirm import')).toBeDisabled()
  await csv.fill(first)
  await button(p, 'Preview rows').click()
  await f.getByLabel('Opening stock location').selectOption('b1')
  await button(p, 'Confirm import').click()
  await expect(p.getByRole('row').filter({ hasText: 'Lemon tea' })).toContainText('4')
  const exportFile = p.waitForEvent('download')
  await button(p, 'Export').click()
  expect((await exportFile).suggestedFilename()).toBe('Products.csv')
  await button(p, 'Barcode labels').click()
  await f.getByLabel('Label quantity').fill('2')
  await button(p, 'Add labels').click()
  await f.getByLabel('Label product').selectOption('p0')
  await button(p, 'Add labels').click()
  await expect(f.locator('.label-sheet svg')).toHaveCount(4)
  await f.getByLabel('Width (mm)').fill('35')
  await expect(button(p, 'Print labels')).toBeDisabled()
  await f.getByLabel('Width (mm)').fill('70')
  await capture(p, 'labels')
  await p.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = '1'
    }
  })
  await button(p, 'Print labels').click()
  await expect(p.locator('body')).toHaveAttribute('data-printed', '1')
  await p.keyboard.press('Escape')
  await expect(button(p, 'Barcode labels')).toBeFocused()
})
test('purchase approval and two deliveries preserve order progress and GST', async ({ page: p }) => {
  await login(p)
  await p.goto('/purchases')
  await button(p, 'New purchase').click()
  const f = p.getByRole('dialog')
  await f.getByLabel('Reference').fill('P12-DELIVERY')
  await f.getByLabel('Type').selectOption('Purchase order')
  await f.getByLabel('Supplier').selectOption('sup1')
  await f.getByLabel('Receiving location').selectOption('b1')
  await f.getByLabel('Product').selectOption('p0')
  await f.getByLabel('Quantity').fill('10')
  await f.getByLabel(/Unit cost/).fill('10')
  await f.getByLabel(/Purchase discount/).fill('10')
  await f.getByRole('combobox', { name: 'GST (%)', exact: true }).selectOption('5')
  await f.getByRole('button', { name: 'Save' }).click()
  const row = p
    .getByRole('row')
    .filter({ hasText: 'P12-DELIVERY' })
    .filter({ hasText: 'Purchase order' })
  await row.getByText('Approve', { exact: true }).click()
  await f.getByText('Confirm', { exact: true }).click()
  await expect(row.getByText('Approve', { exact: true })).toHaveCount(0)
  await row.getByText('Receive', { exact: true }).click()
  await f.getByLabel('Units received').fill('11')
  await expect(button(p, 'Confirm')).toBeDisabled()
  await f.getByLabel('Units received').fill('4')
  await expect(f).toContainText('₹37.80')
  await button(p, 'Confirm').click()
  await expect(row).toContainText('4 / 10')
  await row.getByText('Receive', { exact: true }).click()
  await expect(f.getByLabel('Units received')).toHaveValue('6')
  await button(p, 'Confirm').click()
  await expect(row).toContainText('Complete')
  await expect(p.getByRole('row').filter({ hasText: 'P12-DELIVERY / receipt' })).toHaveCount(2)
})
test('register restores checkout after refresh and prints long simulated documents', async ({
  page: p,
}) => {
  await login(p)
  await p.goto('/pos')
  await button(p, 'Open shift').click()
  await p.getByLabel(/Opening cash/).fill('100')
  await button(p, 'Save').click()
  await expect(button(p, 'Close shift')).toBeVisible()
  await p.getByLabel('Scan barcode').fill('8901234567100')
  await p.getByLabel('Scan barcode').press('Enter')
  await p.getByLabel('Line discount %').fill('2')
  await button(p, 'Checkout').click()
  await expect(p.getByLabel('Payment method')).toBeVisible()
  await p.reload()
  await expect(p.getByLabel('Line discount %')).toHaveValue('2')
  await button(p, 'Checkout').click()
  await button(p, 'Record simulated sale').click()
  const preview = p.locator('article.invoice')
  await expect(preview).toContainText('Discount applied')
  await expect(preview).toContainText('Balance at issue')
  await expect(preview).toContainText('Simulated billing')
  await capture(p, 'receipt')
  await p.evaluate(() => {
    window.print = () => {}
  })
  for (const size of ['58mm', '80mm', 'A5', 'A4']) {
    await p.getByLabel('Paper size').selectOption(size)
    await button(p, 'Print').click()
    expect(
      await p.evaluate(() => document.head.querySelector('style:last-child')?.textContent),
    ).toContain(size.includes('mm') ? 'margin: 0' : 'size: ' + size + '; margin: 10mm')
    await p.emulateMedia({ media: 'print' })
    await preview.evaluate((article) => {
      const td = article.querySelector('td')!
      td.textContent = 'Long item '.repeat(10)
      const address = article.querySelector('h3 + div')!
      address.textContent = 'Market Road, Bengaluru '.repeat(10)
      if (!article.querySelector('img')) {
        const logo = document.createElement('img')
        logo.src =
          'data:image/svg+xml,' +
          encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"></svg>')
        article.prepend(logo)
      }
    })
    expect(
      await preview.evaluate(
        (e) => e.scrollWidth <= e.clientWidth + 1 && e.querySelector('img')!.height < 85,
      ),
    ).toBe(true)
    if (size === 'A4') {
      await preview.evaluate((e) => {
        const tr = e.querySelector('tbody tr')!
        for (let i = 0; i < 60; i++) tr.parentElement?.append(tr.cloneNode(true))
      })
      const pdf = await p.pdf({ preferCSSPageSize: true })
      expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length).toBeGreaterThan(1)
    }
    await p.emulateMedia({ media: 'screen' })
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  }
})
test('production rejects development identity flags in storage and query string', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    sessionStorage.setItem('dev-user', 'u0')
    localStorage.setItem('VITE_ENABLE_MOCK_API', 'true')
    localStorage.setItem('VITE_ENABLE_HARDWARE_SIMULATION', 'true')
  })
  await p.goto('http://127.0.0.1:4184/settings?mock=true&VITE_ENABLE_MOCK_API=true')
  await expect(p.getByText('Welcome back')).toBeVisible()
  await expect(p.getByLabel('Fill demo credentials')).toHaveCount(0)
  await expect(p.getByText('Set up business')).toHaveCount(0)
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  expect(
    await p.evaluate(async () => {
      const entries = await Promise.all(
        (await caches.keys()).map(async (k) => (await caches.open(k)).keys()),
      )
      return entries.flat().filter((r) => new URL(r.url).pathname.startsWith('/api/')).length
    }),
  ).toBe(0)
})
test('navigation and direct URL enforce settings across eight roles', async ({ browser }) => {
  test.setTimeout(120000)
  for (const role of [
    'admin',
    'owner',
    'business',
    'manager',
    'accounts',
    'inventory',
    'cashier',
    'employee',
  ]) {
    const p = await browser.newPage()
    try {
      await login(p, role)
      const allowed = ['admin', 'owner', 'business'].includes(role)
      const nav = p.getByRole('link', { name: 'Settings', exact: true })
      if (allowed) await expect(nav.first()).toBeVisible()
      else await expect(nav).toHaveCount(0)
      await p.goto('/settings')
      if (allowed) await expect(button(p, 'Set up business')).toBeVisible()
      else await expect(p.getByText(/don’t have access/)).toBeVisible()
    } finally {
      await p.close()
    }
  }
})
test('major screens use branded titles and fit the workspace', async ({ page: p }) => {
  test.setTimeout(120000)
  await p.setViewportSize({ width: 1440, height: 950 })
  await login(p)
  await p.getByText('Signed in', { exact: true }).waitFor({ state: 'hidden' })
  for (const path of [
    'dashboard',
    'branches',
    'categories',
    'warehouses',
    'customers',
    'suppliers',
    'employees',
    'attendance',
    'accounting',
    'products',
    'inventory',
    'purchases',
    'sales',
    'billing',
    'reports',
    'settings',
    'pos',
  ]) {
    if (path !== 'dashboard') await p.goto('/' + path)
    await p.locator('main.content h1').first().waitFor()
    await expect(p).toHaveTitle(/Easy Inventory/)
    await expect(p.locator('body')).not.toContainText('Something went wrong')
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    if (path === 'dashboard') await p.locator('.recharts-surface').first().waitFor()
    if (path === 'pos') await p.getByLabel('Scan barcode').waitFor()
    await capture(p, path)
    if (path === 'dashboard') {
      await button(p, 'Toggle theme').click()
      await capture(p, 'dashboard-dark')
      await button(p, 'Toggle theme').click()
    }
    for (const width of [360, 390, 768, 1024, 1920, 1440]) {
      await p.setViewportSize({ width, height: 900 })
      await p.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      )
      expect(
        await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        path + ' at ' + width,
      ).toBeLessThanOrEqual(1)
      if (width === 390 && path === 'pos') await capture(p, 'pos-mobile')
    }
  }
})
test('statement downloads include both sides and the outstanding total', async ({ page: p }) => {
  await login(p)
  for (const route of ['customers', 'suppliers']) {
    await p.goto('/' + route)
    await button(p, 'Details').first().click()
    const file = p.waitForEvent('download')
    await button(p, 'Export statement').click()
    const stream = await (await file).createReadStream()
    let csv = ''
    for await (const chunk of stream) csv += chunk
    expect(csv).toContain('Billed (paise)')
    expect(csv).toContain('Paid (paise)')
    expect(csv).toContain('Total outstanding')
    expect(csv).toContain(route === 'customers' ? 'INV-' : 'PIN-')
  }
})
test('weighed variant, alias scan and dispatch preview use issued quantities without a second sale', async ({
  page: p,
}) => {
  await login(p)
  await p.goto('/products')
  const f = p.getByRole('dialog')
  await p.getByRole('row').filter({ hasText: 'SKU-1001' }).getByText('Edit').click()
  await f.getByLabel('Additional codes', { exact: false }).fill('RICE-ALIAS')
  await f.getByLabel('Unit', { exact: true }).fill('g')
  await f.getByLabel(/Variant \/ size/).fill('Sample')
  await f.getByLabel(/MRP/).fill('10')
  await f.getByLabel(/Selling price/).fill('2')
  await f.getByLabel(/Purchase price/).fill('1')
  await f.getByLabel(/Base units/).fill('5')
  await f.getByRole('button', { name: 'Save' }).click()
  const product = p.getByRole('row').filter({ hasText: 'SKU-1001' })
  await expect(product).toContainText('Sample')
  await product.getByText('Details').click()
  await expect(f.getByText('Previous prices', { exact: false }).first()).toBeVisible()
  await button(p, 'Close').click()
  await p.goto('/billing')
  await button(p, 'Create invoice').click()
  await p.getByLabel('Scan barcode').fill('RICE-ALIAS')
  await p.getByLabel('Scan barcode').press('Enter')
  await p.getByLabel('Weight (kg)').fill('0.010')
  await p.getByLabel('Weight (kg)').blur()
  await button(p, 'Add pack of 5').click()
  await expect(p.getByLabel('Weight (kg)')).toHaveValue('0.015')
  await button(p, 'Checkout').click()
  await button(p, 'Record simulated sale').click()
  await expect(f.locator('article')).toContainText('₹30.00')
  await button(p, 'Delivery challan preview').click()
  await expect(f.locator('article')).toContainText('15 g')
  await expect(f.locator('article')).not.toContainText('₹')
  await button(p, 'Show invoice').click()
  await expect(f.locator('article')).toContainText('₹30.00')
  await button(p, 'Close').click()
  await expect(p.getByLabel('Pending sync: 0')).toBeVisible()
  await p.goto('/inventory')
  await expect(
    p
      .getByRole('row')
      .filter({ hasText: 'Indiranagar' })
      .filter({ hasText: 'Basmati' })
      .first()
      .getByRole('cell', { name: '9', exact: true }),
  ).toBeVisible()
})
test('stock counts, damage, movement export and purchase print boundaries', async ({ page: p }) => {
  await login(p)
  const f = p.getByRole('dialog')
  await p.goto('/inventory')
  for (const [reason, qty] of [
    ['Audit', '18'],
    ['Damaged', '3'],
  ]) {
    await button(p, 'Record movement').click()
    await f.getByLabel('Product').selectOption('p0')
    await f.getByLabel('Location').selectOption('b1')
    await f.getByLabel('Reason').selectOption(reason)
    await f.getByLabel(/Units/).fill(qty)
    await f.getByRole('button', { name: 'Save' }).click()
    await expect(f).toHaveCount(0)
  }
  await button(p, 'Movements').click()
  await expect(p.getByRole('row').filter({ hasText: 'Damaged' }).first()).toContainText('15')
  const file = p.waitForEvent('download')
  await button(p, 'Export').click()
  expect((await file).suggestedFilename()).toBe('Movements.csv')
  await p.goto('/purchases')
  await button(p, 'Details').first().click()
  await expect(f.locator('article')).toContainText('Simulated purchase')
  await expect(f.locator('article')).toContainText('GST')
  await expect(button(p, 'Print A5')).toBeVisible()
})
test('global search, notifications and scoped dashboard reconcile a split sale', async ({ page: p }) => {
  await login(p)
  await button(p, 'Notifications').click()
  await button(p, 'Mark visible alerts read').click()
  await expect(p.getByRole('dialog')).toContainText('0 unread stock alerts')
  await button(p, 'Close').click()
  await p.keyboard.press('Control+k')
  await p.getByLabel('Search workspace').fill('8901234567100')
  await p
    .getByRole('dialog')
    .getByRole('link', { name: /SKU-1001/ })
    .click()
  await expect(p.locator('tbody tr')).toHaveCount(1)
  await p.goto('/dashboard')
  await p.getByLabel('Location', { exact: true }).selectOption('b1')
  const metric = async (label: string) =>
    Number(
      (
        await p
          .locator('.metrics')
          .getByText(label, { exact: true })
          .locator('..')
          .locator('h2')
          .innerText()
      ).replace(/[^0-9.-]/g, ''),
    )
  const before = await metric("Today's sales"),
    stock = await metric('Stock units'),
    due = await metric('Outstanding')
  await p.getByText('Open POS', { exact: true }).click()
  await button(p, 'Open shift').click()
  await p.getByLabel(/Opening cash/).fill('0')
  await button(p, 'Save').click()
  await expect(button(p, 'Close shift')).toBeVisible()
  await p.getByLabel('Scan barcode').fill('8901234567100')
  await p.getByLabel('Scan barcode').press('Enter')
  await p.keyboard.press('F4')
  await p.getByLabel('Payment method').selectOption('Split · Cash + UPI')
  await p.getByLabel(/Cash portion/).fill('25.25')
  await button(p, 'Record simulated sale').click()
  const preview = p.locator('article.invoice')
  await expect(preview).toContainText('UPI · ₹669.75')
  const ref = (await preview.locator('h3').first().innerText()).split(' · ')[1]
  await button(p, 'Close').click()
  await expect(p.getByLabel('Pending sync: 0')).toBeVisible()
  await p.goto('/sales')
  await expect(p.getByRole('row').filter({ hasText: ref })).toContainText('Settled')
  await button(p, 'Payments').click()
  await expect(p.getByRole('row').filter({ hasText: ref })).toHaveCount(2)
  await p.goto('/dashboard')
  await p.getByLabel('Location', { exact: true }).selectOption('b1')
  expect(await metric("Today's sales")).toBe(before + 695)
  expect(await metric('Stock units')).toBe(stock - 1)
  expect(await metric('Outstanding')).toBe(due)
})
test('development resource operations validate, paginate and reject a stale write', async ({
  page: p,
}) => {
  await login(p)
  const results = await p.evaluate(async () => {
    const request = (suffix: string, method = 'GET', body?: object) =>
      fetch('/api/v1/' + suffix, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
    const list = await (await request('categories/?page_size=2&ordering=-name')).json()
    const search = await (await request('categories/?search=Groceries')).json()
    const id = list.results[0].id
    const item = 'categories/' + id + '/'
    const edit = await request(item, 'PATCH', { name: 'Shelf' })
    const stale = await request('workspace/', 'POST', {
      revision: 0,
      action: 'stale',
      changes: [{ resource: 'categories', row: list.results[0] }],
    })
    const after = await (await request(item)).json()
    const invalid = await request('products/p0/', 'PATCH', { price: '10.33' })
    const original = await (await request('products/p0/')).json()
    const failed = await request('categories/?simulate=500')
    const removed = await request(item, 'DELETE')
    const missing = await request(item)
    return [
      list.count,
      list.results.length,
      list.results[0].name,
      search.count,
      edit.status,
      stale.status,
      after.name,
      invalid.status,
      original.price,
      failed.status,
      removed.status,
      missing.status,
    ]
  })
  expect(results).toEqual([5, 2, 'Snacks', 1, 200, 409, 'Shelf', 400, '69500', 500, 200, 404])
})

test('v3 migration keeps v2 operator, lease and unsent sales separate in Chromium', async ({ page }) => {
  await page.route('**/upgrade-check', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Offline upgrade</title>' }),
  )
  await page.goto('/upgrade-check')
  const result = await page.evaluate(async () => {
    const source = '/src/offline/database.ts'
    const { InventoryDatabase } = (await import(source)) as typeof import('../src/offline/database')
    const prior = new InventoryDatabase('EasyInventoryDB', 2)
    const entry = {
      id: crypto.randomUUID(),
      operator: crypto.randomUUID(),
      installation: crypto.randomUUID(),
      terminal: crypto.randomUUID(),
      shift: crypto.randomUUID(),
      attempts: 2,
      until: 12345,
      next: 9876,
      status: 'syncing',
    }
    await prior.table('syncQueue').add(entry)
    const stores = prior.tables.map((t) => t.name)
    prior.close()
    const current = new InventoryDatabase()
    await current.open()
    const values = {
      old: stores.length,
      original: entry,
      copied: await current.syncQueue.get(entry.id),
      version: current.verno,
      added: current.tables
        .map((t) => t.name)
        .filter((n) => !stores.includes(n))
        .sort(),
      pending: await current.journal.count(),
    }
    current.close()
    return values
  })
  expect(result.old).toBe(15)
  expect(result.version).toBe(3)
  expect(result.added).toEqual(['allowances', 'grants', 'journal'])
  expect(result.copied).toEqual(result.original)
  expect(result.pending).toBe(0)
})
