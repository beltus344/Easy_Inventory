import { test, expect, type Page } from '@playwright/test'
async function login(p: Page, account = 'admin') {
  await p.goto('/')
  await p.getByLabel('Fill demo credentials').selectOption(account + '@easy.test')
  await p.getByRole('button', { name: 'Sign in' }).click()
  await expect(
    p.getByRole('heading', { name: account === 'employee' ? 'My workday' : 'Dashboard', exact: true }),
  ).toBeVisible()
}
test('protected login and role navigation', async ({ page: p }) => {
  await p.goto('/settings')
  await expect(p).toHaveURL(/login/)
  const databases = await p.evaluate(async () => (await indexedDB.databases()).map((db) => db.name))
  expect(databases).toContain('EasyInventoryDB')
  await login(p, 'cashier')
  await expect(p.getByRole('link', { name: 'Settings' })).toHaveCount(0)
  await p.goto('/settings')
  await expect(p.getByText(/don’t have access/)).toBeVisible()
})
test('create and edit a product', async ({ page: p }) => {
  await login(p)
  await p.getByRole('link', { name: 'Products', exact: true }).click()
  await p.getByRole('button', { name: 'Add product' }).click()
  const form = p.getByRole('dialog')
  await form.getByLabel('Name', { exact: true }).fill('Sample apple')
  await form.getByLabel('SKU').fill('APPLE-01')
  await form.getByLabel(/Purchase price/).fill('50.50')
  await form.getByLabel(/Selling price/).fill('60.50')
  await form.getByRole('button', { name: 'Save' }).click()
  await p.getByRole('row').filter({ hasText: 'Sample apple' }).getByText('Edit').click()
  await form.getByLabel('Name', { exact: true }).fill('Fresh apple')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(p.getByText('Fresh apple')).toBeVisible()
  await p.reload()
  await expect(p.getByText('Fresh apple')).toBeVisible()
})
test('cashier shift, split checkout and print sizes', async ({ page: p }) => {
  await login(p, 'cashier')
  await p.getByText('Open POS').click()
  await p.getByText('Open shift').click()
  const dialog = p.getByRole('dialog')
  await dialog.getByLabel(/Opening cash/).fill('100')
  await dialog.getByText('Save').click()
  await expect(p.getByText('Close shift')).toBeVisible()
  await p.getByLabel('Scan barcode').fill('8901234567100')
  await p.getByLabel('Scan barcode').press('Enter')
  await p.getByText('Checkout', { exact: true }).click()
  await dialog.getByLabel('Payment method').selectOption('Split · Cash + UPI')
  await dialog.getByLabel(/Cash portion/).fill('100')
  await dialog.getByText('Record simulated sale').click()
  await expect(dialog.getByText('Print preview')).toBeVisible()
  for (const size of ['58mm', '80mm', 'A5', 'A4']) {
    await dialog.getByLabel('Paper size').selectOption(size)
    await expect(dialog.locator('article')).toContainText('Basmati Rice')
  }
  await expect(dialog.locator('article')).toContainText('Cash · ₹100.00')
  await expect(dialog.locator('article')).toContainText('UPI · ₹595.00')
})
test('production PWA restores the login shell offline and excludes development identities', async ({
  page: p,
  context,
}) => {
  await p.goto('http://127.0.0.1:4184/products')
  await expect(p.getByText('Welcome back')).toBeVisible()
  await expect(p.getByLabel('Fill demo credentials')).toHaveCount(0)
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await p.reload()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await p.reload()
  await expect(p.getByText('Welcome back')).toBeVisible()
})
test('offline sale is queued and acknowledged on reconnect', async ({ page: p, context }) => {
  await login(p, 'cashier')
  await p.getByText('Open POS').click()
  await p.getByText('Open shift').click()
  const dialog = p.getByRole('dialog')
  await dialog.getByLabel(/Opening cash/).fill('0')
  await dialog.getByText('Save').click()
  await expect(p.getByText('Close shift')).toBeVisible()
  await p.getByLabel('Scan barcode').fill('8901234567100')
  await p.getByLabel('Scan barcode').press('Enter')
  await context.setOffline(true)
  await p.getByText('Checkout', { exact: true }).click()
  await dialog.getByText('Record simulated sale').click()
  await expect(dialog.getByText('Print preview')).toBeVisible()
  await dialog.getByLabel('Close').click()
  await expect(p.getByLabel('Pending sync: 1')).toBeVisible()
  await context.setOffline(false)
  await expect(p.getByLabel('Pending sync: 0')).toBeVisible({ timeout: 16000 })
})
test('mobile navigation, every admin route and theme', async ({ page: p }) => {
  test.setTimeout(120000)
  await p.setViewportSize({ width: 375, height: 812 })
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await login(p)
  await p.getByLabel('Toggle theme').click()
  await expect(p.locator('html')).toHaveClass(/dark/)
  await p.getByLabel('Toggle navigation').click()
  await p.getByRole('link', { name: 'Inventory', exact: true }).click()
  await expect(p.getByRole('heading', { name: 'Inventory', exact: true })).toBeVisible()
  for (const path of [
    'dashboard',
    'inventory',
    'warehouses',
    'branches',
    'products',
    'categories',
    'purchases',
    'customers',
    'suppliers',
    'sales',
    'billing',
    'pos',
    'accounting',
    'employees',
    'attendance',
    'reports',
    'settings',
    'profile',
  ]) {
    await p.goto('/' + path)
    await expect(p.locator('.content h1').first(), path).toBeVisible()
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect.soft(overflow, path).toBeLessThanOrEqual(1)
  }
  expect(errors).toEqual([])
})
test('employee self service persists check-in', async ({ page: p }) => {
  await login(p, 'employee')
  await p.getByRole('button', { name: 'Check in' }).click()
  await expect(p.getByRole('button', { name: 'Check out' })).toBeVisible()
  await p.reload()
  await expect(p.getByRole('button', { name: 'Check out' })).toBeVisible()
})
test('edit permission preferences and simulate hardware', async ({ page: p }) => {
  await login(p)
  await p.goto('/settings')
  await p.getByRole('button', { name: 'Hardware', exact: true }).click()
  await p.getByRole('button', { name: 'Weighing scale' }).click()
  await expect(p.getByText(/1.25 kg/)).toBeVisible()
  await p.getByRole('button', { name: 'Permissions' }).click()
  await p.getByLabel('Price override').check()
  await p.getByRole('button', { name: 'Save permissions' }).click()
  await expect(p.getByText('Permissions saved')).toBeVisible()
  await p.getByRole('button', { name: 'My account', exact: true }).click()
  await p.getByRole('button', { name: 'Sign out' }).click()
  await expect(p.getByText('Welcome back')).toBeVisible()
  await login(p, 'cashier')
  await p.getByText('Open POS').click()
  await p.getByText('Basmati Rice 5 kg', { exact: true }).click()
  await expect(p.getByLabel('Unit price')).toBeVisible()
})
test('invoice entry, hold and resume, preview and return', async ({ page: p }) => {
  await login(p)
  await p.goto('/billing')
  await p.getByRole('button', { name: 'Create invoice' }).click()
  await p.getByText('Basmati Rice 5 kg', { exact: true }).click()
  await p.getByRole('button', { name: 'Hold cart' }).click()
  await p.getByText('Held (1)').click()
  await p.getByText('Resume').click()
  await p.getByLabel('Tax region').selectOption('Interstate')
  await p.getByRole('button', { name: 'Checkout' }).click()
  await p.getByText('Record simulated sale').click()
  const preview = p.getByRole('dialog')
  await expect(preview.locator('article')).toContainText('IGST')
  await expect(preview.getByLabel('Paper size')).toHaveValue('A4')
  await preview.getByLabel('Close').click()
  await expect(p.getByLabel('Pending sync: 0')).toBeVisible()
  await p.getByText('Back to billing').click()
  await p.getByRole('button', { name: 'Return', exact: true }).first().click()
  await p.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(p.getByText('Return recorded')).toBeVisible()
})
test('orders, supplier payments and received goods', async ({ page: p }) => {
  await login(p)
  await p.goto('/purchases')
  await p.getByRole('button', { name: 'New purchase' }).click()
  const f = p.getByRole('dialog')
  await f.getByLabel('Reference').fill('ORDER-987')
  await f.getByLabel('Type').selectOption('Purchase order')
  await f.getByLabel('Supplier').selectOption('sup1')
  await f.getByLabel('Receiving location').selectOption('b1')
  await f.getByLabel('Product').selectOption('p0')
  await f.getByLabel('Quantity').fill('10')
  await f.getByLabel(/Unit cost/).fill('15')
  await f.getByRole('combobox', { name: 'GST (%)', exact: true }).selectOption('5')
  await f.getByRole('button', { name: 'Save' }).click()
  const row = p.getByRole('row').filter({ hasText: 'ORDER-987' })
  await row.getByRole('button', { name: 'Receive' }).click()
  await f.getByText('Confirm').click()
  await row.getByRole('button', { name: 'Pay supplier' }).click()
  await f.getByLabel('Method').selectOption('Bank')
  await f.getByRole('button', { name: 'Save' }).click()
  await expect(row).toContainText('Settled')
  await expect(row).toContainText('₹157.50')
})
test('password recovery and invalid credentials', async ({ page: p }) => {
  await p.goto('/')
  await p.getByLabel('Email address').fill('manager@easy.test')
  await p.getByLabel('Password', { exact: true }).fill('invalid')
  await p.getByRole('button', { name: 'Sign in' }).click()
  await expect(p.getByRole('alert')).toContainText('Incorrect')
  await p.getByText('Forgot password?').click()
  await expect(p.getByRole('heading', { name: 'Forgot password?' })).toBeVisible()
  await p.getByLabel('Email address').fill('manager@easy.test')
  await p.getByRole('button', { name: 'Send reset link' }).click()
  await expect(p.getByLabel('Reset token')).not.toHaveValue('')
  await p.getByLabel('New password', { exact: true }).fill('NewDemo1234')
  await p.getByRole('button', { name: 'Update password' }).click()
  await expect(p.getByText('Welcome back')).toBeVisible()
  await p.getByLabel('Email address').fill('manager@easy.test')
  await p.getByLabel('Password', { exact: true }).fill('NewDemo1234')
  await p.getByRole('button', { name: 'Sign in' }).click()
  await expect(p.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
})
