import { it, expect } from 'vitest'
import { seed } from '@/mocks/fixtures/workspace'
import { catalogEntry } from '@/features/products/catalog'
import { previewCsv, header } from '@/features/products/importCsv'
import { code39 } from '@/features/products/code39'
import { scanProduct } from '@/features/pos/scanner'
import { csvCell } from '@/utils/files'
import { installationChanges } from '@/features/settings/Setup'
import { record, stockByProduct, units } from '@/types/domain'
import { workspace } from '@/api/contracts'
import { balance, partnerBalances } from '@/features/payments/Ledger'

it('validates quoted CSV, amounts, duplicates and quantities before saving', () => {
  const d = seed()
  const input = [
    header,
    '"Tea, ""Gold""",T,4.10,3,5,X,7',
    'Tea,t,4,3,5,,0',
    'Tea,SKU-1001,4,3,5,,0',
    'Tea,U,-1,1,0,,0',
    'Tea,V,1,1,5,,0.5',
    'Tea,W,1,1,5,X,0',
    'Tea,,1,1,5,,0',
    '"Bad,Z,1,1,5,,0',
  ].join('\n')
  const rows = previewCsv(input, d.products)
  expect(rows[0]).toMatchObject({ row: { name: 'Tea, "Gold"', price: '410' }, qty: 7, line: 2 })
  expect(rows.slice(1).every((r) => r.error && !r.row)).toBe(true)
  expect(() => previewCsv('Name,SKEW\nx,x', [])).toThrow(/header/)
  expect(d.products).toHaveLength(15)
})
it('quotes delimiter escapes and prefixes spreadsheet instructions', () => {
  for (const cell of [' =cmd', '\t42', '\rfoo', '\n+1', '-2', '＠xyz', '+1', '@a', '＝5'])
    expect(csvCell(cell).startsWith('"\'')).toBe(true)
  expect(csvCell('Tea",=1')).toBe('"Tea"",=1"')
})
it('reserves existing aliases and serials, saves historical selling prices and checks MRP', () => {
  const [p, q] = seed().products
  const entry = catalogEntry([p], { ...p, price: '1', mrp: '2', otherCodes: 'A1, A2', serial: 'S' })
  expect(JSON.parse(entry.priceHistory)[0].price).toBe(p.price)
  expect(scanProduct([entry], ' A2 ')).toEqual(entry)
  expect(() => catalogEntry([entry], { ...q, barcode: 'A1' })).toThrow(/barcode/)
  expect(() => catalogEntry([entry], { ...q, serial: 'S' })).toThrow(/Serial/)
  expect(() => catalogEntry([], { ...q, mrp: '1' })).toThrow(/MRP/)
  expect(() => catalogEntry([], { ...q, packSize: '0.3' })).toThrow()
})
it('frames basic Code 39 with ten-module quiet zones and known stop and A patterns', () => {
  const { width, bars } = code39('A')
  expect(width).toBe(67)
  expect(bars.map((b) => b.width)).toEqual([1, 1, 3, 3, 1, 3, 1, 1, 1, 3, 1, 1, 3, 3, 1])
  expect(bars.map((b) => b.x).slice(0, 5)).toEqual([10, 14, 16, 20, 24])
  expect(() => code39('*')).toThrow()
  expect(() => code39('unsafe')).toThrow()
})
it('creates linked private installation records once without changing employee accounts', () => {
  const d = seed(),
    values = record({ branchName: 'North', warehouseName: 'Central', registration: 'Registered' })
  expect(() => installationChanges(d, values, 'u0')).toThrow(/GSTIN/)
  const [branch, warehouse, settings] = installationChanges(
    d,
    { ...values, registration: 'Unregistered' },
    'u0',
  )
  expect(warehouse.row.branch).toBe(branch.row.id)
  expect(settings.row.initialWarehouse).toBe(warehouse.row.id)
  expect(settings.row.setup).toBe('Complete')
  expect(() => installationChanges({ ...d, settings: [settings.row] }, values, 'u0')).toThrow(/already/)
})
it('keeps indexed sums equivalent to scoped stock counts and statements', () => {
  const d = seed()
  for (const site of ['', 'b1', 'w1'])
    for (const p of d.products)
      expect(stockByProduct(d.stock, site).get(p.id)).toBe(units(d, site, p.id))
  for (const supplier of [true, false])
    for (const r of supplier ? d.suppliers : d.customers)
      expect(partnerBalances(d, supplier).get(r.id)).toBe(balance(d, r.id, supplier))
})
it('rejects malformed domain scalars and repeated identities before publishing a workspace', () => {
  const d = seed()
  for (const [key, field] of [
    ['products', 'cost'],
    ['sales', 'amount'],
    ['stock', 'qty'],
    ['payments', 'amount'],
  ] as const) {
    const row = d[key][0]
    expect(() => workspace({ ...d, [key]: [{ ...row, [field]: '1.1' }] })).toThrow()
    expect(() => workspace({ ...d, [key]: [row, row] })).toThrow()
  }
})
import { valuation } from '@/features/inventory/valuation'
it('flags replenishment early without changing minimum, stock or valuation', () => {
  const d = seed(),
    before = valuation(d, 'b1')[0]
  const p = d.products[0]
  d.products[0] = catalogEntry(d.products, { ...p, reorder: '25' })
  expect(valuation(d, 'b1')[0]).toMatchObject({
    status: 'Low',
    min: p.min,
    qty: before.qty,
    amount: before.amount,
  })
})
