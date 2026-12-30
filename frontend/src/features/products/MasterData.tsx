import { useState } from 'react'
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useUser } from '@/stores/session'
import { endpoints, list, options, useCommand, type DirectoryName } from '@/api/masters'
import { message } from '@/api/interceptors'
import { Confirm, Tabs, Title } from '@/components/shared/Common'
import { Button } from '@/components/ui/button'
import { Table, amount, type Col } from '@/components/tables/Table'
import { Editor, field, pick } from '@/components/forms/Editor'
import { named, type Row } from '@/types/domain'
import { CatalogLabels } from './Labels'
import { masterFields, payload } from './masterFields'
import { CatalogImport, exportProducts, History } from './CatalogTools'

const pages = {
  products: 'Products',
  categories: 'Categories',
  customers: 'Customers',
  suppliers: 'Suppliers',
} as const
const references: DirectoryName[] = ['Categories', 'Brands', 'Units', 'Tax classes']
const singular = {
  Products: 'product',
  Categories: 'category',
  Brands: 'brand',
  Units: 'unit',
  'Tax classes': 'tax class',
  Customers: 'customer',
  Suppliers: 'supplier',
}

export default function MasterData({ page }: { page: keyof typeof pages }) {
  const [section, select] = useState<DirectoryName>(pages[page])
  return (
    <div className="stack">
      {page === 'categories' && (
        <Tabs values={references} value={section} set={(s) => select(s as DirectoryName)} />
      )}
      <Records key={section} name={section} />
    </div>
  )
}

type Edit = { row?: Row; parent?: Row; conversion?: Row }
function Records({ name }: { name: DirectoryName }) {
  const user = useUser()
  const client = useQueryClient()
  const send = useCommand()
  const [edit, open] = useState<Edit>()
  const [history, view] = useState<Row>()
  const [importing, upload] = useState(false)
  const [search, find] = useState('')
  const [page, go] = useState(1)
  const [status, filter] = useState('Active')
  const [scan, exact] = useState('')
  const products = name === 'Products'
  const trade = name === 'Suppliers' || name === 'Customers'
  const grant = trade ? (name === 'Suppliers' ? 'supplier' : 'customer') : 'catalog'
  const can = (permission: string) => !!user.actions?.includes(permission)
  const write = can(grant + '_write')
  const prices = can('price_write')
  const canArchive = trade ? write : can('catalog_archive')
  const path = endpoints[name]
  const searchParams = { search, page, status, page_size: 20, ...(scan ? { barcode: scan } : {}) }
  const data = useQuery({
    queryKey: ['records', name, user.id, searchParams],
    queryFn: ({ signal }) => list(name, searchParams, signal),
  })
  const sources: DirectoryName[] =
    products && edit ? references : name === 'Categories' ? ['Categories'] : []
  const refs = useQueries({
    queries: sources.map((source) => ({
      queryKey: ['choices', source, user.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => options(source, signal),
    })),
  })
  const choices = Object.fromEntries(sources.map((key, i) => [key, refs[i].data])) as Partial<
    Record<DirectoryName, Row[]>
  >
  const fields = masterFields(name, choices, prices, !!(edit?.parent || edit?.row?.parent))
  const cols: Col[] = products
    ? [
        [
          'name',
          'Product',
          (r) => (
            <div className="row">
              {r.image && <img width="32" alt="" src={r.image} />}
              {r.name} {r.variant}
            </div>
          ),
        ],
        ['sku', 'SKU'],
        ['unit', 'Unit'],
        ['barcode', 'Barcode'],
        amount('price', 'Selling price'),
        ['min', 'Minimum'],
        ['reorder', 'Reorder'],
      ]
    : trade
      ? [
          ['code', 'Code'],
          ['name', 'Name'],
          ['phone', 'Phone'],
          ['email', 'Email'],
          ['gstin', 'GSTIN'],
          name === 'Customers' ? ['pricing', 'Pricing'] : ['terms_days', 'Terms (days)'],
        ]
      : name === 'Categories'
        ? [
            ['name', 'Name'],
            ['kind', 'Type'],
            ['parent', 'Parent', (row) => named(choices.Categories ?? [], row.parent)],
            ['description', 'Description'],
          ]
        : name === 'Units'
          ? [
              ['code', 'Unit'],
              ['dimension', 'Dimension'],
              ['scale', 'Decimal places'],
            ]
          : name === 'Tax classes'
            ? [
                ['system', 'System'],
                ['code', 'Classification code'],
                ['description', 'Description'],
              ]
            : [['name', 'Name']]

  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['records', name] }),
      client.invalidateQueries({ queryKey: ['choices', name] }),
      ...(products ? [client.invalidateQueries({ queryKey: ['prices'] })] : []),
    ])
    go(1)
    find('')
    exact('')
  }
  async function archive(r: Row) {
    try {
      await send(path + '/' + r.id + '/archive', {
        version: Number(r.version),
        reason: 'Archived in ' + name,
      })
      await refresh()
      toast.success('Archived')
      return true
    } catch (e) {
      toast.error(message(e))
      return false
    }
  }
  const rows = data.data?.rows ?? []
  const original = edit?.row
  const item = original
    ? {
        ...original,
        weighted: original.weighted === 'true' ? 'Yes' : 'No',
        expiryTracking: original.expiryTracking === 'true' ? 'Yes' : 'No',
      }
    : undefined
  return (
    <div className="stack">
      <Title
        name={name}
        note={
          trade
            ? name === 'Suppliers' && can('purchase_read')
              ? 'Review supplier orders and deliveries in Purchases. Payables are disabled.'
              : 'Account balances are pending integration.'
            : products
              ? can('stock_read')
                ? 'Choose a location in Inventory to review availability and movements.'
                : 'Shared product catalog'
              : 'Shared catalog configuration'
        }
      >
        {products && can('catalog_import') && (
          <Button variant="outline" onClick={() => upload(true)}>
            Import CSV
          </Button>
        )}
        {products && can('catalog_export') && (
          <Button variant="outline" onClick={exportProducts}>
            Export CSV
          </Button>
        )}
        {products && rows.length > 0 && status === 'Active' && <CatalogLabels items={rows} />}
        {write && (!products || prices) && (
          <Button onClick={() => open({})}>Add {singular[name]}</Button>
        )}
      </Title>
      {products && (
        <p className="text-sm">
          Manage brands, units and tax classes in Categories. Labels use the current page.
        </p>
      )}
      <div className="row wrap between">
        <Tabs
          values={['Active', 'Archived']}
          value={status}
          set={(value) => {
            filter(value)
            go(1)
          }}
        />
        <div className="row wrap">
          <input
            aria-label={'Search ' + name}
            type="search"
            value={search}
            placeholder={'Search ' + name}
            onChange={(e) => {
              find(e.target.value)
              go(1)
            }}
          />
          {products && (
            <input
              aria-label="Exact barcode"
              placeholder="Exact barcode"
              value={scan}
              onChange={(e) => {
                exact(e.target.value)
                go(1)
              }}
            />
          )}
        </div>
      </div>
      {data.isError ? (
        <p role="alert">
          {message(data.error)} <Button onClick={() => data.refetch()}>Retry</Button>
        </p>
      ) : data.isPending ? (
        <p role="status">Loading {name}…</p>
      ) : (
        <>
          <Table
            compact
            size={20}
            title={name}
            rows={rows}
            cols={cols}
            actions={(r) => (
              <>
                {products && (
                  <Button size="sm" variant="outline" onClick={() => view(r)}>
                    Prices
                  </Button>
                )}
                {r.active === 'true' && (
                  <>
                    {write && (
                      <Button size="sm" variant="outline" onClick={() => open({ row: r })}>
                        Edit
                      </Button>
                    )}
                    {products && write && prices && !r.parent && (
                      <Button size="sm" variant="outline" onClick={() => open({ parent: r })}>
                        Add variant
                      </Button>
                    )}
                    {products && write && (
                      <Button size="sm" variant="outline" onClick={() => open({ conversion: r })}>
                        Conversion
                      </Button>
                    )}
                    {canArchive && (
                      <Confirm
                        label="Archive"
                        description={'Archive ' + r.name + '? Its identifiers remain reserved.'}
                        run={() => archive(r)}
                      />
                    )}
                  </>
                )}
              </>
            )}
          />
          <div className="row wrap justify-end">
            <small>
              {data.data.count} records · Page {page}
            </small>
            <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </Button>
            <Button variant="outline" disabled={!data.data.next} onClick={() => go(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
      {refs.some((r) => r.isError) ? (
        <p role="alert">
          Unable to load catalog choices.{' '}
          <Button onClick={() => refs.forEach((r) => void r.refetch())}>Retry</Button>
        </p>
      ) : edit && refs.some((r) => r.isPending) ? (
        <p role="status">Loading choices…</p>
      ) : edit?.conversion ? (
        <Editor
          title={'Unit conversion · ' + edit.conversion.sku + ' to ' + edit.conversion.unit}
          onClose={() => open(undefined)}
          fields={[
            pick(
              'unit',
              'From unit',
              (choices.Units ?? []).map((r) => r.code).filter((code) => code !== edit.conversion?.unit),
            ),
            { ...field('numerator', 'Base units (numerator)', 'number'), min: 1 },
            { ...field('denominator', 'Source units (denominator)', 'number'), min: 1 },
          ]}
          submit={async (r) => {
            const sku = edit.conversion!
            await send(
              'catalog/conversions',
              {
                sku: sku.id,
                unit: r.unit,
                numerator: Number(r.numerator),
                denominator: Number(r.denominator),
              },
              sku.version,
            )
            await refresh()
            toast.success('Conversion saved')
            return true
          }}
        />
      ) : (
        edit && (
          <Editor
            title={
              edit.parent
                ? 'Add variant · ' + edit.parent.name
                : (original ? 'Edit ' : 'Add ') + singular[name]
            }
            fields={fields}
            initial={item}
            onClose={() => open(undefined)}
            submit={async (row) => {
              const body = payload(name, row, fields, edit.parent)
              await send(
                path + (original ? '/' + original.id : ''),
                body,
                original?.version,
                original ? 'patch' : 'post',
              )
              filter('Active')
              await refresh()
              toast.success('Saved')
              return true
            }}
          />
        )
      )}
      {history && <History item={history} close={() => view(undefined)} />}
      {importing && <CatalogImport close={() => upload(false)} refresh={refresh} />}
    </div>
  )
}
