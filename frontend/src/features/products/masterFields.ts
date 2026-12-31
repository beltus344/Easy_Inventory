import { field, nameField, pick, type Field } from '@/components/forms/Editor'
import type { DirectoryName } from '@/api/masters'
import type { Row } from '@/types/domain'
import { categoryFields } from '../categories/Categories'
import { contactFields } from '../customers/Partners'

const optional = (key: string, label: string) => field(key, label, undefined, true)
const fraction = (key: string, label: string, initial: string) => ({
  ...field(key, label, 'number'),
  initial,
  step: 0.000001,
})
const yesNo = (key: string, label: string) => ({ ...pick(key, label, ['No', 'Yes']), initial: 'No' })
const decimal = (key: string, label: string) => ({
  ...field(key, label, 'number', true),
  step: 0.000001,
  max: 100,
})
const pricing: Field[] = [
  field('price', 'Selling price (₹)', 'money'),
  field('cost', 'Purchase price (₹)', 'money', true),
  field('mrp', 'MRP (₹)', 'money', true),
  field('wholesale', 'Wholesale price (₹)', 'money', true),
  decimal('gst', 'GST rate (%)'),
  { ...pick('taxMode', 'Default pricing', ['Inclusive', 'Exclusive']), initial: 'Exclusive' },
]

export function masterFields(
  name: DirectoryName,
  options: Partial<Record<DirectoryName, Row[]>>,
  prices: boolean,
  variant: boolean,
): Field[] {
  switch (name) {
    case 'Categories':
      return [...categoryFields(options.Categories ?? []), optional('description', 'Description')]
    case 'Brands':
      return [nameField]
    case 'Units':
      return [
        field('code', 'Unit code'),
        pick('dimension', 'Dimension', ['count', 'mass', 'volume', 'length']),
        { ...field('scale', 'Decimal places', 'number'), initial: '0', max: 6 },
      ]
    case 'Tax classes':
      return [
        pick('system', 'System', ['HSN', 'SAC']),
        field('code', 'Classification code'),
        optional('description', 'Description'),
      ]
    case 'Customers':
      return [
        ...contactFields,
        optional('code', 'Customer code'),
        optional('shipping', 'Shipping address'),
        ...(prices
          ? [
              { ...pick('pricing', 'Pricing', ['Retail', 'Wholesale']), initial: 'Retail' },
              decimal('discount', 'Additional discount (%)'),
            ]
          : []),
      ]
    case 'Suppliers':
      return [
        ...contactFields,
        optional('code', 'Supplier code'),
        field('terms_days', 'Payment terms (days)', 'number', true),
      ]
    case 'Products':
      return [
        ...(variant
          ? [field('variant', 'Variant / size')]
          : [
              nameField,
              optional('description', 'Description'),
              pick('category', 'Category or subcategory', options.Categories ?? [], true),
              pick('brand', 'Brand', options.Brands ?? [], true),
              field('image', 'Product image', 'image', true),
            ]),
        field('sku', 'SKU'),
        optional('barcode', 'Barcode'),
        optional('otherCodes', 'Additional codes (comma separated)'),
        {
          ...pick(
            'unit',
            'Unit',
            (options.Units ?? []).map((r) => r.code),
          ),
          initial: 'pcs',
        },
        ...(prices
          ? [
              ...pricing,
              field('nonTaxable', 'Non-taxable for local checkout', 'checkbox', true),
              pick(
                'taxClass',
                'HSN/SAC',
                (options['Tax classes'] ?? []).map((r) => ({ ...r, name: r.system + ' ' + r.code })),
                true,
              ),
              optional('reason', 'Price change reason'),
            ]
          : []),
        fraction('min', 'Minimum stock', '0'),
        fraction('reorder', 'Reorder level', '0'),
        fraction('packSize', 'Base units per pack', '1'),
        yesNo('weighted', 'Weighted product'),
        { ...pick('tracking', 'Tracking', ['none', 'batch', 'serial', 'both']), initial: 'none' },
        yesNo('expiryTracking', 'Track expiry'),
      ]
  }
}

export function payload(name: DirectoryName, row: Row, fields: Field[], parent?: Row) {
  const data: Record<string, unknown> = {}
  for (const f of fields) {
    const k = f.key
    const v = row[k]
    if (!v && ['code', 'reason'].includes(k)) continue
    if (k === 'discount' && !v) {
      data[k] = '0'
      continue
    }
    if (k === 'nonTaxable') data[k] = v === 'true'
    else if (k === 'weighted' || k === 'expiryTracking') data[k] = v === 'Yes'
    else if (
      [
        'parent',
        'category',
        'brand',
        'taxClass',
        'mrp',
        'wholesale',
        'cost',
        'gst',
        'terms_days',
      ].includes(k)
    )
      data[k] = v || null
    else data[k] = v
  }
  if (name === 'Products') {
    delete data.barcode
    delete data.otherCodes
    if (row.otherCodes && !row.barcode) throw Error('Enter a primary barcode first.')
    data.barcodes = [row.barcode, ...(row.otherCodes || '').split(',')]
      .map((v) => v?.trim())
      .filter(Boolean)
    if (parent) {
      data.parent = parent.id
      data.name = parent.name
    }
  }
  return data
}
