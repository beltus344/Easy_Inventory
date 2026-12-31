import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite'

const code = readFileSync(0, 'utf8').trim()
const password = randomBytes(24).toString('base64url')
process.env.VITE_ENABLE_MOCK_API = 'false'
process.env.VITE_ENABLE_HARDWARE_SIMULATION = 'false'
process.env.VITE_API_BASE_URL = '/api/v2/'
const target = process.argv[2]
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(target))
const server = await createServer({
  server: {
    host: '127.0.0.1',
    port: 5185,
    proxy: { '^/api/v[12]/': { target } },
  },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'chrome' })
  const page = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(30000)
  const routes = []
  page.on('request', (r) => routes.push(new URL(r.url()).pathname))
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const fill = (name, value) => page.getByLabel(name, { exact: true }).fill(value)
  await page.goto('/setup', { waitUntil: 'domcontentloaded' })
  await fill('Activation code', code)
  await click('Continue setup')
  await fill('Legal business name', 'Example Retail')
  await fill('Display name', 'Test shop')
  await fill('Business phone', '9123456789')
  await fill('Business email', 'office@example.invalid')
  await fill('Address', 'Market Street')
  await click('Save')
  await page.getByLabel('GST registration').selectOption('Unregistered')
  await fill('State', 'Karnataka')
  await fill('Financial year starts', '2026-04-01')
  await click('Save')
  await fill('New branch name', 'North shop')
  await fill('City', 'Bengaluru')
  await fill('New warehouse name', 'North depot')
  await fill('POS terminal name', 'Till 7')
  await click('Save')
  await fill('Provisional reference prefix', 'INV')
  await click('Save')
  await fill('Owner name', 'Test Owner')
  await fill('Owner email', 'owner@example.invalid')
  await click('Save')
  await fill('Owner password', password)
  await fill('Confirm password', password)
  await click('Create business and owner')
  await page.waitForURL('**/login')
  await fill('Email address', 'owner@example.invalid')
  await fill('Password', password)
  await click('Sign in')
  await page.waitForURL('**/dashboard')
  await expect(page.getByLabel('Branch')).toContainText('North shop')
  await expect(page.getByLabel('Warehouse')).toContainText('North depot')
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'csrftoken')
  const created = await page.request.post('/api/v2/users/', {
    headers: { 'X-CSRFToken': csrf.value },
    data: {
      email: 'worker@example.invalid',
      name: 'Employee test',
      password,
      roles: ['Employee'],
      branches: [await page.getByLabel('Branch').inputValue()],
      warehouses: [],
    },
  })
  assert.equal(created.status(), 201)
  await page.reload()
  await expect(page.getByText('Test Owner', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Warehouse')).toContainText('North depot')
  await checkDirectories(page)
  await checkBooks(page)
  await checkStock(page)
  await page.goto('/pos')
  await page.waitForURL('**/unauthorized')
  await page.getByText('Return home').click()
  await click('Sign out')
  await page.waitForURL('**/login')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.goto('/setup', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/Installation complete/)).toBeVisible()
  assert.equal((await page.request.get('/api/v2/users/')).status(), 401)
  await page.goto('/login')
  await fill('Email address', 'worker@example.invalid')
  await fill('Password', password)
  await click('Sign in')
  await page.waitForURL('**/me')
  await expect(page.getByLabel('Warehouse')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Products' })).toHaveCount(0)
  assert.equal((await page.request.get('/api/v2/products/')).status(), 403)
  assert.equal((await page.request.get('/api/v2/warehouses/')).status(), 403)
  for (const path of [
    'users',
    'roles',
    'pos/terminals',
    'sales',
    'shifts',
    'payments',
    'refunds',
    'returns',
    'inventory/reconciliation',
    'purchases/returns',
    'purchases/matches',
  ])
    assert.equal((await page.request.get('/api/v2/' + path + '/')).status(), 403)
  for (const path of ['billing', 'accounting', 'inventory', 'purchases', 'settings', 'pos', 'sales']) {
    await page.goto('/' + path)
    await page.waitForURL('**/unauthorized')
  }
  await page.goto('/branches')
  await page.waitForURL('**/unauthorized')
  assert(!routes.some((r) => /^\/api\/v[12]\/(workspace|sync)\/|mockServiceWorker/.test(r)))
  assert.deepEqual(
    await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name)),
    [],
  )
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  assert(!stored.includes(code) && !stored.includes(password))
} finally {
  await browser?.close()
  await server.close()
}

async function checkDirectories(page) {
  const dialog = page.getByRole('dialog')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const goto = async (name) => {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page).toHaveURL(new URL('/' + name.toLowerCase(), page.url()).href)
    await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible()
  }
  const fill = (label, text) => dialog.getByLabel(label).fill(text)
  const save = async () => {
    await click('Save')
    await expect(dialog).toHaveCount(0)
  }
  const row = (name) => page.getByRole('row').filter({ hasText: name })
  const action = (name, button) => row(name).getByRole('button', { name: button, exact: true }).click()
  const archive = async (resource, text) => {
    await action(text, 'Archive')
    const [response] = await Promise.all([
      page.waitForResponse((r) => {
        const path = new URL(r.url()).pathname
        return (
          r.request().method() === 'POST' &&
          path.startsWith('/api/v2/' + resource + '/') &&
          path.endsWith('/archive/')
        )
      }),
      click('Confirm'),
    ])
    assert.equal(response.status(), 200)
    assert.equal((await response.json()).status, 'saved')
    // The modal hides background rows from accessibility queries until it closes.
    await expect(dialog).toHaveCount(0)
    await expect(row(text)).toHaveCount(0)
    await click('Archived')
    await expect(row(text)).toBeVisible()
  }
  await goto('Categories')
  await click('Add category')
  await fill('Name', 'Grocery')
  await save()
  await click('Add category')
  await fill('Name', 'Rice')
  await dialog.getByLabel('Parent category').selectOption({ label: 'Grocery' })
  await save()
  await expect(row('Rice')).toContainText('Grocery')
  await click('Brands')
  await click('Add brand')
  await fill('Name', 'North mill')
  await save()
  await click('Units')
  await click('Add unit')
  await fill('Unit code', 'box')
  await dialog.getByLabel('Dimension').selectOption('count')
  await save()
  await expect(row('box')).toBeVisible()
  await click('Tax classes')
  await click('Add tax class')
  await dialog.getByLabel('System').selectOption('HSN')
  await fill('Classification code', '0012')
  await save()
  await expect(row('0012')).toBeVisible()
  await goto('Products')
  await click('Add product')
  await fill('Name', 'Brown rice')
  await fill('SKU', 'BROWN')
  await fill('Barcode', '001001')
  await dialog.getByLabel('Brand').selectOption({ label: 'North mill' })
  await dialog.getByLabel('Category or subcategory').selectOption({ label: 'Rice' })
  await dialog.getByLabel('HSN/SAC').selectOption({ label: 'HSN 0012' })
  await fill('GST rate', '5')
  await fill('Selling price', '42.75')
  await fill('Purchase price', '35.10')
  await save()
  await page.reload()
  await expect(row('BROWN')).toContainText('001001')
  await action('BROWN', 'Edit')
  await fill('Selling price', '45.50')
  await save()
  await expect(row('BROWN')).toContainText('45.50')
  await action('BROWN', 'Prices')
  await expect(dialog).toContainText('42.75')
  await page.keyboard.press('Escape')
  await click('Barcode labels')
  await click('Add labels')
  await expect(dialog.getByRole('img', { name: 'Code 39 001001' })).toBeVisible()
  await page.keyboard.press('Escape')
  await action('BROWN', 'Conversion')
  await dialog.getByLabel('From unit').selectOption('box')
  await fill('Base units (numerator)', '12')
  await fill('Source units (denominator)', '1')
  await save()
  await action('BROWN', 'Add variant')
  await fill('Variant / size', 'Small')
  await fill('SKU', 'SMALL')
  await fill('Barcode', '00073')
  await dialog.getByRole('checkbox', { name: /Non-taxable/ }).check()
  await fill('Selling price', '27.50')
  await save()
  await expect(row('SMALL')).toContainText('27.50')
  const [file] = await Promise.all([page.waitForEvent('download'), click('Export CSV')])
  assert.equal(file.suggestedFilename(), 'catalog.csv')
  await click('Import CSV')
  await dialog.getByLabel('Product CSV').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Name,SKU,Price,Cost,GST,Barcode,Unit,MRP,Wholesale\nBread,BREAD,18.00,12,5,00002,pcs,20,17\n',
    ),
  })
  await click('Confirm import')
  await expect(row('BREAD')).toBeVisible()
  await archive('products', 'BREAD')
  for (const [name, item, phone] of [
    ['Customers', 'customer', '9523456789'],
    ['Suppliers', 'supplier', '9623456789'],
  ]) {
    await goto(name)
    await click('Add ' + item)
    await fill('Name', 'Local ' + item)
    await fill('Phone', phone)
    await save()
    await action(phone, 'Edit')
    await fill('Name', 'Updated ' + item)
    await save()
    await page.reload()
    await expect(row(phone)).toContainText('Updated ' + item)
    await expect(page.getByText('Outstanding', { exact: true })).toHaveCount(0)
    await archive(name.toLowerCase(), phone)
    await expect(row(phone)).toContainText('Updated ' + item)
  }
}

async function checkBooks(page) {
  const dialog = page.getByRole('dialog')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const goto = async (name) => {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page).toHaveURL(new URL('/' + name.toLowerCase(), page.url()).href)
    await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible()
  }
  const field = (name) => dialog.getByLabel(name, { exact: true })
  const select = (name) => dialog.getByRole('combobox', { name, exact: true })
  const save = async (name = 'Save') => {
    await click(name)
    await expect(dialog).toHaveCount(0, { timeout: 10000 })
  }
  const row = (name) => page.getByRole('row').filter({ hasText: name })
  await goto('Accounting')
  for (const [code, kind] of [
    ['100', 'asset'],
    ['400', 'income'],
  ]) {
    await click('Add account')
    await field('Account code').fill(code)
    await field('Name').fill('Demo ' + kind)
    await select('Classification').selectOption(kind)
    await select('Account use').selectOption('Posting')
    await save()
    await expect(row('Demo ' + kind)).toBeVisible()
  }
  await click('Periods')
  await click('Add period')
  await select('Financial year').selectOption({ index: 1 })
  await field('First day').fill('2026-04-01')
  await field('End date (exclusive)').fill('2026-05-01')
  await save()
  await expect(row('2026-04-01')).toBeVisible()
  await click('Journal drafts')
  await click('Add journal draft')
  await field('Reference').fill('J-TEST')
  await field('Description').fill('Test journal')
  await field('Date').fill('2026-04-02')
  for (let i = 0; i < 2; i++) {
    await select('Account')
      .nth(i)
      .selectOption({ index: i + 1 })
    await field('Amount (₹)').nth(i).fill('78.09')
  }
  await save('Save draft')
  await page.reload()
  await click('Journal drafts')
  await expect(row('J-TEST')).toContainText('draft')
  await click('Financial audit')
  await expect(row('finance.journal.created')).toBeVisible()
  await goto('Billing')
  await click('Add document draft')
  await field('Reference').fill('Q-TEST')
  await field('Date').fill('2026-04-02')
  await select('Product').selectOption({ index: 1 })
  await field('Unit price (₹)').fill('15.98')
  await save('Save draft')
  await expect(row('Q-TEST')).toContainText('15.98')
  await page.reload()
  await row('Q-TEST').getByRole('button', { name: 'Edit' }).click()
  await expect(field('Unit price (₹)')).toHaveValue('15.98')
  await field('Reference').fill('Q-REVISED')
  await save('Save draft')
  await expect(row('Q-REVISED')).toBeVisible()
  await click('Print settings')
  await click('Add template')
  await select('Document type').selectOption('quotation')
  await select('Invoice paper').selectOption('A4')
  await select('Thermal receipt').selectOption('80mm')
  await save()
  await expect(row('quotation')).toContainText('80mm')
  await click('Number series')
  await click('Add series')
  await select('Branch for scope').selectOption({ index: 1 })
  await select('Financial year').selectOption({ index: 1 })
  await select('Document type').selectOption('quotation')
  await select('Scope').selectOption('business')
  await field('Permanent prefix (uppercase)').fill('QUO')
  await save()
  await expect(row('QUO')).toContainText('Inactive')
  await expect(page.locator('[data-sonner-toast][data-type="success"]').first()).toHaveCSS(
    'pointer-events',
    'none',
  )
}

async function checkStock(page) {
  const get = async (path) => (await (await page.request.get('/api/v2/' + path + '/')).json()).results
  const sites = await get('inventory/sites')
  const shop = sites.find((s) => !s.warehouse)
  const depot = sites.find((s) => s.warehouse)
  const sku = (await get('products')).find((p) => p.sku === 'BROWN').id
  const small = (await get('products')).find((p) => p.sku === 'SMALL').id
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Create user' }).click()
  const account = page.getByRole('dialog')
  await account.getByLabel('Name', { exact: true }).fill('Reviewer')
  await account.getByLabel('Email address').fill('review@example.invalid')
  await account.getByLabel('New password').fill(password)
  const check = (name) => account.getByRole('checkbox', { name, exact: typeof name === 'string' })
  await expect(check('Business Owner')).toHaveCount(0)
  await check('Manager').check()
  await expect(check('Employee')).toBeDisabled()
  await expect(check(/North depot/)).toHaveCount(0)
  await check(/North shop/).check()
  await check(/North depot/).check()
  await check('Till 7').check()
  const saveAccess = account.getByRole('button', { name: 'Save access' })
  const [manager] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/users/') && r.request().method() === 'POST'),
    saveAccess.click(),
  ])
  assert.equal(manager.status(), 201)
  const accountRow = page.getByRole('row').filter({ hasText: 'review@example.invalid' })
  await expect(accountRow).toContainText('Manager')
  await expect(accountRow).toContainText('North depot')
  for (const status of ['Inactive', 'Active']) {
    await accountRow.getByRole('button', { name: 'Edit access' }).click()
    await check('Active account').setChecked(status === 'Active')
    await saveAccess.click()
    await expect(accountRow).toContainText(status)
  }

  const reviewer = await browser.newPage({ baseURL: server.resolvedUrls.local[0] })
  await reviewer.goto('/login')
  await reviewer.getByLabel('Email address').fill('review@example.invalid')
  await reviewer.getByLabel('Password', { exact: true }).fill(password)
  await reviewer.getByRole('button', { name: 'Sign in', exact: true }).click()
  await reviewer.waitForURL('**/dashboard')
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const click = (name) => button(page, name).click()
  const fill = (name, value) => dialog.getByLabel(name, { exact: true }).fill(value)
  const row = (p, text) => p.getByRole('row').filter({ hasText: text === 'BROWN' ? /BROWN/ : text })
  const navigate = async (p, name) => {
    await p.getByRole('link', { name, exact: true }).click()
    await expect(p.getByRole('heading', { name, level: 1, exact: true })).toBeVisible()
    await p.getByLabel('Stock location').selectOption(shop.id)
    await expect(p.getByLabel('Stock location')).toHaveValue(shop.id)
  }
  const save = async (p = page) => {
    const form = p.getByRole('dialog')
    await form.getByLabel('Reason').fill('Physical check')
    await button(form, 'Save').click()
    await expect(form).toHaveCount(0)
  }
  const approve = async (tab, name) => {
    await expect(button(page, name)).toHaveCount(0)
    await navigate(reviewer, tab === 'Orders' ? 'Purchases' : 'Inventory')
    await button(reviewer, tab).click()
    await expect(row(reviewer, tab === 'Orders' ? 'PO-1' : 'BROWN')).toContainText('pending')
    await button(reviewer, name).click()
    await save(reviewer)
    await click('Refresh')
  }
  await page.getByRole('link', { name: 'Suppliers', exact: true }).click()
  await click('Add supplier')
  await fill('Name', 'Rice mill')
  await fill('Phone', '9623456790')
  await click('Save')
  await expect(dialog).toHaveCount(0)
  await navigate(page, 'Inventory')
  await click('Opening stock')
  await dialog.getByRole('combobox', { name: 'Product', exact: true }).selectOption(sku)
  await fill('Quantity', '5')
  await save()
  await expect(row(page, 'BROWN')).toContainText('5 pcs')
  await click('Opening stock')
  await dialog.getByRole('combobox', { name: 'Product', exact: true }).selectOption(small)
  await fill('Quantity', '2')
  await save()
  await expect(row(page, 'SMALL')).toContainText('2 pcs')
  const addSmall = async () => {
    const option = dialog.getByRole('option', { name: /SMALL/ })
    await expect(option).toHaveCount(1)
    await dialog.getByLabel('Add stock line').selectOption(await option.getAttribute('value'))
  }
  await button(row(page, 'BROWN'), 'Count').click()
  await fill('Counted quantity', '4')
  await fill('Count note', 'Shelf audit')
  await addSmall()
  await dialog.getByLabel('Counted quantity').last().fill('3')
  await save()
  await click('Counts')
  await expect(row(page, 'BROWN')).toContainText('pending')
  await approve('Counts', 'Reconcile')
  await expect(row(page, 'BROWN')).toContainText('reconciled')
  await click('Balances')
  await expect(row(page, 'BROWN')).toContainText('4 pcs')
  await expect(row(page, 'SMALL')).toContainText('3 pcs')
  await button(row(page, 'BROWN'), 'Transfer').click()
  await dialog.getByLabel('Destination').selectOption(depot.id)
  await fill('Quantity', '3')
  await addSmall()
  await dialog.getByLabel('Quantity', { exact: true }).last().fill('1')
  await save()
  await click('Transfers')
  await expect(row(page, 'BROWN')).toContainText('pending')
  await approve('Transfers', 'Approve')
  await click('Dispatch')
  await save()
  await expect(row(page, 'BROWN')).toContainText('dispatched')
  await page.getByLabel('Stock location').selectOption(depot.id)
  await click('Report discrepancy')
  await dialog.getByLabel('Transfer line').selectOption({ index: 1 })
  await fill('Quantity', '1')
  await save()
  await expect(row(page, 'BROWN')).toContainText('Discrepancy reported')
  for (const n of ['1', '2']) {
    await click('Receive')
    const fields = dialog.getByLabel('Quantity', { exact: true })
    await fields.first().fill(n)
    if (n === '1') await fields.nth(1).fill('1')
    await fill('Delivery reference', 'T-' + n)
    await save()
  }
  await expect(row(page, 'BROWN')).toContainText('received')
  await click('Reconciliation')
  await expect(row(page, 'BROWN')).toContainText('Consistent')
  await expect(row(page, 'SMALL')).toContainText('Consistent')
  await navigate(page, 'Purchases')
  await click('New order')
  await fill('Order reference', 'PO-1')
  await dialog
    .getByRole('combobox', { name: 'Supplier', exact: true })
    .selectOption({ label: 'Rice mill' })
  await dialog.getByRole('combobox', { name: 'Product', exact: true }).selectOption(sku)
  await fill('Unit cost (₹)', '7.05')
  await fill('Quantity', '4')
  await click('Add line')
  await dialog.getByRole('combobox', { name: 'Product', exact: true }).last().selectOption(small)
  await dialog.getByLabel('Unit cost (₹)').last().fill('2.50')
  await dialog.getByLabel('Quantity', { exact: true }).last().fill('2')
  await save()
  await expect(row(page, 'PO-1')).toContainText('pending')
  await approve('Orders', 'Approve')
  for (const ref of ['DEL-1', 'DEL-2']) {
    await click('Receive')
    await fill('Delivery reference', ref)
    const orderLine = async (code) => {
      const select = dialog.getByLabel('Order line').last()
      const option = select.getByRole('option', { name: new RegExp(code) })
      await select.selectOption(await option.getAttribute('value'))
      await dialog.getByLabel('Quantity', { exact: true }).last().fill('2')
    }
    await orderLine('BROWN')
    if (ref === 'DEL-1') {
      await click('Add line')
      await orderLine('SMALL')
    }
    await save()
    await expect(row(page, 'PO-1')).toContainText(ref === 'DEL-1' ? 'partial' : 'received')
  }
  await click('Receipts')
  await expect(row(page, 'PO-1')).toHaveCount(2)
  await button(row(page, 'DEL-1'), 'Return goods').click()
  await fill('Return reference', 'RT-1')
  await dialog.getByRole('group', { name: /SMALL/ }).getByLabel('Return quantity').fill('1')
  await save()
  await click('Returns')
  await expect(row(page, 'RT-1')).toContainText('Test Owner')
  await expect(button(page, 'Approve')).toHaveCount(0)
  await button(reviewer, 'Returns').click()
  await button(row(reviewer, 'RT-1'), 'Approve').click()
  await save(reviewer)
  await click('Refresh')
  await expect(row(page, 'RT-1')).toContainText('returned')
  await page.getByRole('link', { name: 'Billing', exact: true }).click()
  await click('Add document draft')
  await fill('Reference', 'SUP-1')
  await fill('Date', '2026-04-02')
  await dialog.getByLabel('Document type').selectOption('invoice')
  const supplier = (await get('suppliers')).find((s) => s.name === 'Rice mill')
  await dialog.getByRole('combobox', { name: 'Supplier', exact: true }).selectOption(supplier.id)
  await dialog.getByRole('combobox', { name: 'Product', exact: true }).selectOption(sku)
  await fill('Base quantity', '2')
  await fill('Unit price (₹)', '7.05')
  await click('Save draft')
  await expect(row(page, 'SUP-1')).toBeVisible()
  await navigate(page, 'Purchases')
  await click('Receipts')
  await button(row(page, 'DEL-2'), 'Match invoice').click()
  await dialog.getByLabel('Supplier invoice draft').selectOption({ index: 1 })
  await save()
  await click('Matches')
  await expect(row(page, 'SUP-1')).toContainText('matched')
  await checkRegister(reviewer, page)
  await reviewer.close()
}

async function checkRegister(cashier, owner) {
  const click = (name, p = cashier) => p.getByRole('button', { name, exact: true }).click()
  const go = (p, name) => p.getByRole('link', { name, exact: true }).click()
  const dialog = cashier.getByRole('dialog')
  await go(cashier, 'Point of sale')
  await cashier.getByLabel('Opening cash').fill('100')
  await click('Open shift')
  await cashier.getByRole('button', { name: /SMALL/ }).waitFor()
  await cashier.keyboard.press('F2')
  await cashier.keyboard.type('00073')
  await cashier.keyboard.press('Enter')
  await click('Hold cart')
  await click('Held carts (1)')
  await click('Resume')
  await expect(cashier.getByRole('button', { name: 'Checkout', exact: true })).toBeEnabled()
  await cashier.keyboard.press('F4')
  await dialog.getByLabel('Cash received').fill('30')
  await expect(dialog).toContainText('Change ₹2.50')
  let recovered = false
  cashier.on('response', (res) => {
    if (res.url().includes('/commands/') && res.ok()) recovered = true
  })
  await cashier.route(
    '**/api/v2/pos/checkout/',
    async (route) => {
      const saved = await route.fetch()
      assert.equal(saved.status(), 201)
      await route.abort('failed')
    },
    { times: 1 },
  )
  await click('Record sale')
  await expect(dialog).toContainText('No GST invoice')
  assert(recovered)
  for (const format of ['A4', 'A5', '58mm', '80mm']) {
    await dialog.getByLabel('Paper').selectOption(format)
    await expect(dialog.locator('article')).toContainText('SMALL')
  }
  await cashier.keyboard.press('Escape')
  await go(cashier, 'Sales')
  await click('Receipt')
  await expect(dialog).toContainText('Change ₹2.50')
  await cashier.keyboard.press('Escape')
  await click('Return sale')
  await dialog.getByLabel('Condition').selectOption('sellable')
  await dialog.getByLabel('Reason').fill('Intact unopened item')
  await click('Confirm')
  await expect(dialog).toHaveCount(0)
  await go(owner, 'Sales')
  await click('Returns', owner)
  await click('Approve', owner)
  await owner.getByRole('dialog').getByLabel('Reason').fill('Inspected at counter')
  await click('Confirm', owner)
  await expect(owner.getByText(/sellable · refunded/)).toBeVisible()
  await go(cashier, 'Point of sale')
  await expect(cashier.getByText(/Expected ₹100.00/)).toBeVisible()
  await click('Close shift')
  await dialog.getByLabel('Counted cash').fill('100')
  await click('Submit count')
  await expect(cashier.getByRole('button', { name: 'Open shift' })).toBeVisible()
  // Lose both the posting response and the immediate command lookup.
  // A fresh page must recover the same electronic sale without sending it again.
  await cashier.getByLabel('Opening cash').fill('100')
  await click('Open shift')
  await cashier.getByRole('button', { name: /SMALL/ }).click()
  await click('Checkout')
  await dialog.getByLabel('Cash allocation').fill('0')
  await dialog.getByLabel('UPI allocation').fill('27.50')
  await dialog.getByLabel('UPI reference').fill('LOCAL-5588')
  let submissions = 0
  await cashier.route('**/api/v2/pos/checkout/', async (route) => {
    submissions++
    const saved = await route.fetch()
    assert.equal(saved.status(), 201)
    await route.abort('failed')
  })
  const lookup = '**/api/v2/commands/*/'
  await cashier.route(lookup, (route) => route.abort('failed'))
  const shiftRead = /\/api\/v2\/shifts\/\?/
  await cashier.route(shiftRead, (route) => route.abort('failed'))
  await click('Record sale')
  await expect(cashier.getByText(/Unable to confirm this checkout/)).toBeVisible()
  await expect(cashier.getByRole('button', { name: 'Close shift' })).toHaveCount(0)
  await cashier.unroute(shiftRead)
  await cashier.unroute(lookup)
  await cashier.reload()
  await click('Confirm and open receipt')
  await expect(dialog).toContainText('No GST invoice')
  assert.equal(submissions, 1)
  await dialog.getByText('Return eligibility in base units').click()
  await expect(dialog).toContainText('Sold 1 · Pending 0 · Returned 0 · Remaining 1')
  await cashier.keyboard.press('Escape')
  await go(cashier, 'Sales')
  await click('Return sale')
  await dialog.getByLabel('Condition').selectOption('sellable')
  await dialog.getByLabel('Reason').fill('Unopened electronic purchase')
  await click('Confirm')
  await expect(dialog).toHaveCount(0)
  await click('Refresh', owner)
  await click('Approve', owner)
  const review = owner.getByRole('dialog')
  await review.getByLabel('Reason').fill('Checked item and original sale')
  await click('Confirm', owner)
  await expect(owner.getByText(/Refund outstanding/)).toBeVisible()
  await expect(owner.getByText(/Awaiting external settlement/)).toBeVisible()
  await click('Outstanding', owner)
  await expect(owner.getByText(/Manually recorded, unverified/)).toBeVisible()
  await go(cashier, 'Point of sale')
  await click('Close shift')
  await dialog.getByLabel('Counted cash').fill('100')
  const blocked = cashier.waitForResponse((r) => r.url().endsWith('/close/') && r.status() === 409)
  await click('Submit count')
  assert.match((await (await blocked).json()).detail, /accept the electronic refund handover/)
  await cashier.keyboard.press('Escape')
  await click('Accept handover', owner)
  await review.getByLabel('Reason').fill('Assigned for follow-up')
  await click('Confirm', owner)
  await expect(owner.getByText(/Responsibility accepted by/)).toBeVisible()
  await cashier.reload()
  await expect(cashier.getByText(/Expected ₹100.00/)).toBeVisible()
  await click('Close shift')
  await dialog.getByLabel('Counted cash').fill('100')
  await click('Submit count')
  await expect(cashier.getByRole('button', { name: 'Open shift' })).toBeVisible()
  await click('Refresh', owner)
  await expect(owner.getByText(/UPI.*Refund outstanding/)).toBeVisible()
  assert.deepEqual(
    await cashier.evaluate(async () => (await indexedDB.databases()).map((db) => db.name)),
    [],
  )
}
