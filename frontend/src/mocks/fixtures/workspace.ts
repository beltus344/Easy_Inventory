import { subDays } from 'date-fns'
import { blank, record, stockKey } from '@/types/domain'
import { today } from '@/utils/format'
import { accounts } from './users'
export function seed() {
  const d = blank()
  d.branches = [
    record({ name: 'Indiranagar', city: 'Bengaluru', state: 'Karnataka' }, 'b1'),
    record({ name: 'Koramangala', city: 'Bengaluru', state: 'Karnataka' }, 'b2'),
  ]
  d.warehouses = [record({ name: 'Central warehouse', branch: 'b1', city: 'Bengaluru' }, 'w1')]
  d.categories = ['Groceries', 'Beverages', 'Personal care', 'Household', 'Snacks'].map((name, i) =>
    record({ name, kind: 'Category' }, 'c' + i),
  )
  d.products = [
    'Basmati Rice 5 kg',
    'Filter Coffee 250 g',
    'Hand Wash 500 ml',
    'Floor Cleaner 1 L',
    'Salted Cashews 200 g',
    'Aashirvaad Atta 5 kg',
    'Masala Chai 500 g',
    'Coconut Oil 250 ml',
    'Dishwash Gel 500 ml',
    'Banana Chips 100 g',
    'Toor Dal 1 kg',
    'Lime Soda 300 ml',
    'Bath Soap 125 g',
    'Laundry Liquid 2 L',
    'Dark Chocolate 100 g',
  ].map((name, i) => {
    const price = [695, 249, 130, 189, 265, 285, 325, 155, 99, 60, 179, 40, 55, 375, 120][i]
    return record(
      {
        name,
        sku: 'SKU-' + (1001 + i),
        barcode: '8901234567' + (100 + i),
        category: 'c' + (i % 5),
        unit: 'pcs',
        gst: i % 5 === 0 ? '5' : '18',
        cost: String(price * 70),
        price: String(price * 100),
        wholesale: String(price * 90),
        min: '10',
        hsn: i % 5 === 0 ? '1006' : '',
        status: 'Active',
      },
      'p' + i,
    )
  })
  for (const loc of [...d.branches, ...d.warehouses])
    for (const [i, p] of d.products.entries()) {
      d.stock.push(
        record(
          {
            location: loc.id,
            product: p.id,
            qty: String(i === 2 ? 0 : i === 4 ? 3 : (i * 37 + 24) % 89),
          },
          stockKey(loc.id, p.id),
        ),
      )
    }
  d.customers = ['Ananya Rao', 'Oak Café', 'Kabir Mehta', 'Neha Sinha', 'Ravi Kumar'].map((name, i) =>
    record({ name, phone: '987654320' + i, pricing: i === 1 ? 'Wholesale' : 'Retail' }, 'cust' + i),
  )
  d.suppliers = ['Malabar Traders', 'Horizon Foods', 'Metro Distributors'].map((name, i) =>
    record({ name, phone: '912340001' + i }, 'sup' + i),
  )
  d.employees = accounts.map((u, i) =>
    record(
      {
        id: u.id,
        role: u.role,
        name: u.name,
        email: u.email,
        status: 'Active',
        department: i > 4 ? 'Operations' : 'Office',
        designation: u.role,
      },
      u.id,
    ),
  )
  d.settings = [
    record(
      {
        name: 'Green Mart',
        state: 'Karnataka',
        prefix: 'INV',
        thermal: '80mm',
        paper: 'A4',
        taxMode: 'Inclusive',
        coupon: 'SAVE10',
        discount: '10',
      },
      'business',
    ),
  ]
  d.accounts = ['Cash', 'Bank', 'Sales', 'Purchases', 'Operating expenses', 'Capital'].map((name, i) =>
    record({ name, kind: ['Asset', 'Asset', 'Income', 'Expense', 'Expense', 'Equity'][i] }, 'a' + i),
  )
  for (let i = 0; i < 180; i++) {
    const date = today(subDays(new Date(), Math.floor(i / 3))),
      location = i % 3 ? 'b1' : 'b2',
      customer = d.customers[i % 5].id,
      method = ['Cash', 'UPI', 'UPI', 'Card', 'Cash'][i % 5]
    const p = d.products[(i * 7) % 15],
      qty = 2 + ((i * 17) % 22),
      amount = String(qty * Number(p.price)),
      tax = String(Math.round((Number(amount) * Number(p.gst)) / (100 + Number(p.gst))))
    const sale = record(
      {
        name: 'INV-' + (2480 - i),
        kind: 'GST invoice',
        customer,
        location,
        date,
        amount,
        tax,
        cost: String(Number(p.cost) * qty),
        operator: 'u6',
        lines: JSON.stringify([
          {
            product: p.id,
            name: p.name,
            price: Number(p.price),
            qty,
            gst: Number(p.gst),
            tax: Number(tax),
            amount: Number(amount),
            hsn: p.hsn,
          },
        ]),
        taxMode: 'Inclusive',
        region: 'Local',
      },
      's' + i,
    )
    d.sales.push(sale)
    if (i % 11)
      d.payments.push(
        record({ name: sale.name, document: sale.id, customer, method, amount, date, location }),
      )
    if (i % 2 === 0) {
      const bill = record(
        {
          name: 'PIN-' + (760 - i),
          kind: 'Purchase invoice',
          status: 'Received',
          supplier: d.suppliers[i % 3].id,
          location,
          date,
          product: p.id,
          qty: String(qty),
          price: p.cost,
          amount: String(qty * Number(p.cost) + Math.round(qty * Number(p.cost) * 0.05)),
          gst: '5',
          tax: String(Math.round(qty * Number(p.cost) * 0.05)),
        },
        'pi' + i,
      )
      d.purchases.push(bill)
      if (i % 8)
        d.payments.push(
          record({
            name: bill.name,
            document: bill.id,
            supplier: bill.supplier,
            method: 'Bank',
            amount: bill.amount,
            date,
            location,
          }),
        )
    }
    if (i % 12 === 0)
      d.entries.push(
        record({
          name: 'Delivery charges',
          kind: 'Expense',
          location,
          date,
          amount: '45000',
          debit: 'a4',
          credit: 'a0',
        }),
      )
  }
  return d
}
