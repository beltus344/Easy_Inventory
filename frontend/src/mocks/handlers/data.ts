import { catalogEntry } from '@/features/products/catalog'
import { eligibleParents } from '@/features/categories/hierarchy'
import { schemas } from '@/types/models'
import { checkoutConflict } from './checkout'
import { matches } from '@/offline/sync/dispatch'
import { stocked, archiveWarning } from '@/features/inventory/valuation'
import { postings, type Sale } from '@/features/sales/transactions'
import { server, table, resolveAccount } from '../state'
import { http, HttpResponse } from 'msw'
import { can, type User } from '@/constants/access'
import { type Batch, type Data, type Row, resources, owners, record, change } from '@/types/domain'
import { seed } from '../fixtures/workspace'
import { root, current, fail } from './auth'

export async function transaction(fn: (d: Data, u: User) => Response) {
  const u = current()
  if (!u) return fail('Session expired.', 401)
  try {
    return await server.transaction('rw', table, async () => {
      const existing = await table.get('workspace')
      const data = existing?.data ?? seed()
      const revision = data.revision
      const account = resolveAccount(u, data)
      if (!account) return fail('Account inactive.', 401)
      const result = fn(data, account)
      if (result.ok && (!existing || revision !== data.revision))
        await table.put({ id: 'workspace', data })
      return result
    })
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Server error', 500)
  }
}
export function visible(d: Data, u: User) {
  const view = { ...d }
  for (const r of resources)
    if (!can(u, owners[r]) && !['settings', 'branches', 'warehouses', 'stock', 'categories'].includes(r))
      view[r] = []
  if (can(u, 'accounting')) view.shifts = d.shifts
  if (can(u, 'me')) {
    view.attendance = d.attendance.filter((r) => r.employee === u.id)
    view.employees = d.employees.filter((r) => r.id === u.id)
    view.stock = []
  }
  view.payments = d.payments.filter((p) => (p.supplier ? can(u, 'purchases') : can(u, 'billing')))
  if (!can(u, 'settings'))
    view.settings = d.settings.map((s) =>
      record(
        Object.fromEntries(
          Object.entries(s).filter(
            ([key]) =>
              !key.startsWith('role-') &&
              ![
                'ownerName',
                'ownerEmail',
                'setupBy',
                'initialTerminal',
                'terminalName',
                'email',
                'phone',
              ].includes(key),
          ),
        ),
        s.id,
      ),
    )
  if (can(u, 'me')) view.settings = []
  if (!can(u, 'products')) view.stock = []
  if (!can(u, 'products') && !can(u, 'categories')) view.categories = []
  return view
}
export function commit(d: Data, u: User, batch: Batch) {
  const draft = { ...d, audit: [...d.audit] }
  const response = applyBatch(draft, u, batch)
  if (response.ok) Object.assign(d, draft)
  return response
}
function applyBatch(d: Data, u: User, batch: Batch) {
  if (batch.revision !== d.revision) return fail('Workspace changed. Refresh and try again.', 409)
  if (!batch.changes?.length) return fail('Empty request.')
  for (const { resource: r, row, remove } of batch.changes) {
    if (!resources.includes(r) || !row?.id) return fail('Invalid record.')
    if (r === 'payments' && !can(u, row.supplier ? 'write:purchases' : 'write:billing'))
      return fail('Payment permission denied.', 403)
    if (r === 'payments' && d.payments.some((p) => p.id === row.id))
      return fail('Payment already recorded.', 409)
    if (
      r === 'shifts' &&
      row.status === 'Open' &&
      d.shifts.some(
        (s) =>
          s.id !== row.id &&
          s.status === 'Open' &&
          s.location === row.location &&
          s.operator === row.operator &&
          s.terminal === row.terminal,
      )
    )
      return fail('Shift already open.', 409)
    if (r === 'sales' && (remove || d.sales.some((s) => s.id === row.id)))
      return fail('Issued documents cannot be edited.', 409)
    if (r === 'products' && (remove || row.status === 'Archived') && stocked(d, row.id))
      return fail(archiveWarning, 409)
    if (
      r === 'audit' ||
      (r === 'employees' &&
        !can(u, 'write:settings') &&
        (row.role !== 'Employee' || d.employees.some((e) => e.id === row.id && e.role !== 'Employee')))
    )
      return fail('Restricted operation.', 403)
    if (
      r === 'devices' &&
      d.devices.some((v) => v.id !== row.id && v.serial.toLowerCase() === row.serial.toLowerCase())
    )
      return fail('Duplicate device serial.', 409)
    const special =
      (r === 'payments' && can(u, 'write:purchases') && row.supplier) ||
      (r === 'attendance' && can(u, 'write:me') && row.employee === u.id) ||
      (['stock', 'movements'].includes(r) &&
        !remove &&
        batch.changes.some(
          (c) =>
            !c.remove &&
            c.row.location === row.location &&
            ((c.resource === 'sales' && can(u, 'write:billing')) ||
              (c.resource === 'purchases' &&
                can(u, 'write:purchases') &&
                c.row.product === row.product)),
        ))
    if (!can(u, ('write:' + owners[r]) as `write:${(typeof owners)[typeof r]}`) && !special)
      return fail('Permission denied.', 403)
    if (
      !remove &&
      [
        'products',
        'customers',
        'suppliers',
        'branches',
        'warehouses',
        'employees',
        'categories',
      ].includes(r) &&
      !row.name?.trim()
    )
      return fail('Name required.')
    if (
      r === 'categories' &&
      !remove &&
      row.parent &&
      !eligibleParents(d.categories, row.id).has(row.parent)
    )
      return fail('Choose a valid parent outside this category’s own branch.')
    if (r === 'products' && !remove && row.status !== 'Archived') {
      try {
        Object.assign(row, catalogEntry(d.products, row))
      } catch (e) {
        return fail(e instanceof Error ? e.message : 'Invalid catalog entry.')
      }
    }
    if (r === 'stock' && (!Number.isSafeInteger(+row.qty) || Number(row.qty) < 0))
      return fail('Insufficient stock.')
    if (
      !remove &&
      Object.hasOwn(schemas, r) &&
      !schemas[r as keyof typeof schemas].safeParse(row).success
    )
      return fail('Invalid ' + r + ' record.')
    // A rename must not change the default selling branch or move an edited item off its page.
    if (
      !remove &&
      ['branches', 'warehouses', 'categories', 'products'].includes(r) &&
      d[r].some((x) => x.id === row.id)
    ) {
      d[r] = d[r].map((x) => (x.id === row.id ? row : x))
    } else {
      d[r] = d[r].filter((x) => x.id !== row.id)
      if (!remove) d[r].unshift(row)
    }
  }
  d.revision++
  d.audit.unshift(
    record({
      name: batch.action,
      actor: u.name,
      actorId: u.id,
      revision: String(d.revision),
      at: new Date().toISOString(),
      details: batch.changes.map((c) => c.resource + ' ' + c.row.id).join(', '),
    }),
  )
  return HttpResponse.json(visible(d, u))
}
export const dataHandlers = [
  http.post(root + '/sync/', async ({ request }) => {
    const body = (await request.json()) as Sale & { id: string }
    return transaction((d, u) => {
      if (
        body.id !== body.sale?.id ||
        request.headers.get('Idempotency-Key') !== body.id ||
        body.sale.operator !== u.id
      )
        return fail('Invalid transaction.')
      if (!can(u, 'write:billing')) return fail('Permission denied.', 403)
      const existing = d.sales.find((r) => r.id === body.id)
      if (existing && !matches(body, d)) return fail('Transaction conflict.', 409)
      if (!existing) {
        try {
          const problem = checkoutConflict(d, body.sale, u)
          if (problem) return fail(problem, 409)
          const result = commit(d, u, {
            revision: d.revision,
            changes: postings(d, body),
            action: 'Sale synchronized',
          })
          if (!result.ok) return result
        } catch {
          return fail('Stock conflict. Reconcile before retrying.', 409)
        }
      }
      return HttpResponse.json({ accepted: body.id, workspace: visible(d, u) })
    })
  }),
  http.get(root + '/workspace/', () => transaction((d, u) => HttpResponse.json(visible(d, u)))),
  http.post(root + '/workspace/', async ({ request }) => {
    const b = (await request.json()) as Batch
    return transaction((d, u) => commit(d, u, b))
  }),
  ...['/:resource/', '/:resource/:id/'].map((path) =>
    http.all(root + path, async ({ request, params }) => {
      const resource = resources.find((r) => r === params.resource)
      if (!resource) return fail('Unknown resource.', 404)
      const body = ['POST', 'PATCH'].includes(request.method)
        ? ((await request.json()) as Row)
        : undefined
      return transaction((d, u) => {
        if (!can(u, owners[resource])) return fail('Permission denied.', 403)
        const q = new URL(request.url).searchParams
        if (q.get('simulate') === '500') return fail('Simulated server failure.', 500)
        const rows = visible(d, u)[resource],
          found = rows.find((r) => r.id === params.id)
        if (params.id && !found) return fail('Missing record.', 404)
        if (request.method === 'GET') {
          if (found) return HttpResponse.json(found)
          const key = q.get('ordering') || 'name',
            size = Math.max(1, Number(q.get('page_size') || 25)),
            start = (Number(q.get('page') || 1) - 1) * size
          const filtered = rows
            .filter(
              (r) =>
                JSON.stringify(r)
                  .toLowerCase()
                  .includes((q.get('search') || '').toLowerCase()) &&
                (!q.get('location') || r.location === q.get('location')),
            )
            .sort(
              (a, b) =>
                String(a[key.replace(/^-/, '')]).localeCompare(b[key.replace(/^-/, '')], 'en', {
                  numeric: true,
                }) * (key.startsWith('-') ? -1 : 1),
            )
          return HttpResponse.json({
            count: filtered.length,
            results: filtered.slice(start, start + size),
          })
        }
        if (
          !['POST', 'PATCH', 'DELETE'].includes(request.method) ||
          (!found && request.method !== 'POST')
        )
          return fail('Invalid method.', 405)
        return commit(d, u, {
          revision: d.revision,
          action: request.method + ' ' + resource,
          changes: [
            change(resource, record({ ...found, ...body }, found?.id), request.method === 'DELETE'),
          ],
        })
      })
    }),
  ),
]
