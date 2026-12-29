import { expect, test } from '@playwright/test'

test('stabilized layout, accessible checkout and six viewport sizes', async ({ page: p }) => {
  test.setTimeout(90000)
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  const shot = async (name: string) => {
    await p.evaluate(() => document.fonts.ready)
    if (process.env.PHASE_SCREENSHOTS)
      await p.screenshot({ path: 'docs/phase-11/screenshots/' + name + '.png', animations: 'disabled' })
  }
  const go = async (path: string) => {
    await p.goto('/' + path)
    await p.locator('main.content h1').first().waitFor()
  }
  const fits = async () =>
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1)
  await p.setViewportSize({ width: 1440, height: 960 })
  await p.goto('/')
  await p.getByLabel('Fill demo credentials').waitFor()
  await shot('01-login')
  await p.getByLabel('Fill demo credentials').selectOption('admin@easy.test')
  await button('Sign in').click()
  await p.locator('.recharts-cartesian-axis-tick-value').first().waitFor()
  await p.getByText('Signed in', { exact: true }).waitFor({ state: 'hidden' })
  await shot('02-dashboard')
  await button('Toggle theme').click()
  const tick = p.locator('.recharts-cartesian-axis-tick-value').first()
  await expect(tick).toHaveCSS('fill', 'rgb(166, 181, 199)')
  await shot('09-dashboard-dark')
  await button('Toggle theme').click()
  await go('products')
  await p.locator('.catalog tbody tr').first().waitFor()
  await shot('03-products')
  await button('Add product').click()
  await p.getByRole('dialog').waitFor()
  await shot('07-add-product')
  await p.keyboard.press('Escape')
  await expect(button('Add product')).toBeFocused()
  await go('inventory')
  await expect(p.locator('[data-state="Low"]').first()).toBeVisible()
  await expect(p.locator('[data-state="Out of stock"]').first()).toBeVisible()
  await shot('04-inventory')
  await go('settings')
  await expect(button('Backup')).toBeInViewport()
  await shot('06-settings')
  await button('Backup').click()
  await expect(button('Request persistent storage')).toBeVisible()
  await go('pos')
  const scan = p.getByLabel('Scan barcode')
  await scan.fill('8901234567')
  await scan.press('Enter')
  await expect(p.getByText(/No exact barcode/)).toBeVisible()
  await expect(p.getByText('Cart (0)')).toBeVisible()
  for (let i = 0; i < 2; i++) {
    await scan.fill('8901234567100')
    await scan.press('Enter')
  }
  await expect(p.locator('.basket')).toContainText('₹1,390.00')
  for (const [width, height, name] of [
    [1440, 960, '05-pos'],
    [1920, 1080, '12-pos-wide'],
    [1024, 768, '13-pos-compact'],
    [768, 1024, '14-pos-tablet'],
    [390, 844, '08-pos-phone'],
    [360, 800, '15-pos-small'],
  ] as const) {
    await p.setViewportSize({ width, height })
    await fits()
    expect(
      await p
        .locator('.register .tabs button')
        .evaluateAll((nodes) => nodes.every((n) => n.scrollWidth <= n.clientWidth + 1)),
    ).toBe(true)
    if (width <= 800) await expect(button('Checkout')).toBeInViewport({ ratio: 1 })
    expect((await button('Remove item').boundingBox())!.width).toBeGreaterThanOrEqual(44)
    await shot(name)
  }
  await button('Checkout').click()
  await expect(p.getByText('Open cashier shift')).toBeVisible()
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 768, height: 1024 })
  await go('inventory')
  await button('Toggle theme').click()
  await shot('10-inventory-tablet')
  await p.setViewportSize({ width: 375, height: 812 })
  await go('products')
  await expect(button('Details').first()).toBeInViewport()
  await expect(p.getByText('₹695.00', { exact: true }).first()).toBeVisible()
  await fits()
  await shot('11-products-phone')
  await go('settings')
  await p.getByLabel('Settings section').selectOption('Backup')
  await expect(button('Request persistent storage')).toBeVisible()
})
