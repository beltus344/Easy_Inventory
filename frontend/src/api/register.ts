import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { isAxiosError } from 'axios'
import { toast } from 'sonner'
import { useUser } from '@/stores/session'
import { foundation } from './client'
import { rupees } from './finance'
import { message } from './interceptors'
import { useCommand } from './masters'

const id = z.uuid(),
  text = z.string(),
  amount = z.string().regex(/^\d+$/),
  version = z.int().positive()
export const till = z.object({ branch: id, site: id, terminal: id })
export const terminal = till.extend({ id, name: text, location: text, registered: z.boolean() })
const attempt = z.object({ checkoutId: id, cartId: id })
export type Attempt = z.infer<typeof attempt>
export const shift = till.extend({
  checkouts: z.array(attempt),
  id,
  version,
  state: text,
  operator: id,
  name: text,
  cashier: text,
  location: text,
  expected: amount,
  opening: amount,
  counted: amount.nullable(),
  variance: text.nullable(),
  created_at: text,
  notes: text,
})
export type Shift = z.infer<typeof shift>
export const activeDrawer = { own: true, state: 'active' } as const
export const offer = z.object({
  id,
  name: text,
  sku: text,
  variant: text,
  version,
  price: amount.nullable(),
  available: text,
  blocked: text,
  unit: text,
  units: z.array(text),
  serialized: z.boolean(),
  packSize: text,
  weighted: z.boolean(),
})
const line = z.object({
  product: id,
  productVersion: version,
  expectedPrice: amount,
  unit: text.optional(),
  quantity: text,
  serial: text.optional(),
  label: text,
  units: z.array(text),
})
export type Line = z.infer<typeof line>
export const held = z.object({ id, version, state: text, customer: id.nullable(), lines: z.array(line) })
export const sale = z.object({
  id,
  site: id,
  name: text,
  cashier: text,
  created_at: text,
  total: amount,
  status: text,
  returned: text.nullable(),
})
export const movement = z.object({ id, delta: text, kind: text, reason: text, created_at: text })
const request = till.extend({
  id,
  shift: id,
  version,
  cashier: text,
  operator: id,
  name: text,
  reason: text,
  state: text,
})
export const adjustment = request.extend({ delta: text })
export const returned = request.extend({
  total: amount,
  sale: id,
  condition: text,
  settlement: text,
  originalShift: id,
  items: z.array(z.object({ line: id, sku: text, quantity: text, condition: text })),
  reviewedBy: id.nullable(),
  reviewedAt: text.nullable(),
  transferable: z.boolean(),
  obligations: z.array(
    z.object({
      id,
      original: id,
      method: text,
      state: z.enum(['pending', 'approved', 'settled', 'cancelled']),
      amount,
      paymentStatus: z.enum(['retained', 'unverified']),
      settlementStatus: z.enum([
        'awaiting_approval',
        'cancelled',
        'cash_settled',
        'mixed_blocked',
        'awaiting_external_settlement',
      ]),
      acceptedName: text.nullable(),
      acceptedBy: id.nullable(),
      acceptedAt: text.nullable(),
      settlement: id.nullable(),
    }),
  ),
})
export const payment = z.object({
  id,
  sale: id,
  amount,
  allocated: amount,
  reserved: amount,
  refunded: amount,
  remaining: amount,
  method: text,
  status: text,
  reference: text,
})
export const refund = z.object({ id, sale: id, amount, request: id })
export const receipt = z.object({
  returnLimits: z.array(
    z.object({ line: id, sku: text, sold: text, pending: text, returned: text, remaining: text }),
  ),
  snapshot: z.object({
    sale: id,
    finalizedAt: text,
    terminal: text,
    site: text,
    operator: text,
    total: amount,
    business: z.object({ name: text, address: text, logo: text }),
    party: z.object({ name: text }).nullable(),
    layout: z.object({ footer: text, thermal: text, paper: text }),
    lines: z.array(
      z.object({
        name: text,
        variant: text,
        sku: text,
        entered: text,
        enteredUnit: text,
        gross: amount,
        rate: z.string().regex(/^\d+(?:\.0+)?$/),
        unit: text,
        splits: z.array(z.object({ batch: text.nullable(), serial: text.nullable(), quantity: text })),
      }),
    ),
    payments: z.array(
      z.object({ method: text, amount, tendered: amount, change: amount, status: text }),
    ),
  }),
})
export const money = (value: string) =>
  value.startsWith('-') ? '−₹' + rupees(value.slice(1)) : '₹' + rupees(value)
export const quantity = (value: string) =>
  value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value
export function context(row: z.infer<typeof till>) {
  return till.parse(row)
}
type Params = Record<string, string | number | boolean>
export async function pageOf<T>(
  path: string,
  schema: z.ZodType<T>,
  params: Params,
  signal?: AbortSignal,
) {
  const { data } = await foundation.get(path + '/', { params, signal })
  return z.object({ results: z.array(schema), count: z.number(), next: text.nullable() }).parse(data)
}
export function usePage<T>(path: string, schema: z.ZodType<T>, params: Params = {}, enabled = true) {
  const user = useUser()
  return useQuery({
    queryKey: ['register', user.id, path, params],
    queryFn: ({ signal }) => pageOf(path, schema, params, signal),
    retry: false,
    enabled,
    staleTime: 0,
  })
}
const checkoutStatus = z.object({
  id,
  operation: z.literal('pos.checkout'),
  state: z.enum(['saved', 'conflict']),
  result: z.object({
    commandId: id,
    resourceId: id.optional(),
    status: text.optional(),
    detail: text.optional(),
  }),
})

export function readCheckout(data: unknown, expected: Attempt) {
  const { id, state, result } = checkoutStatus.parse(data)
  if (
    id !== expected.checkoutId ||
    result.commandId !== id ||
    (state === 'saved'
      ? result.status !== 'saved' || result.resourceId !== expected.cartId
      : !result.detail || result.resourceId !== undefined)
  )
    throw Error(
      'Checkout details do not match this cart. Keep the shift open and review the transaction.',
    )
  return { state, detail: result.detail }
}

export async function checkCheckout(item: Attempt) {
  try {
    return readCheckout((await foundation.get('commands/' + item.checkoutId + '/')).data, item)
  } catch (e) {
    if (isAxiosError(e) && e.response?.status === 404)
      return { state: 'absent' as const, detail: undefined }
    throw e
  }
}

export function useRegisterCommand() {
  const user = useUser()
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const command = useCommand()
  async function run(path: string, body: Record<string, unknown>, version?: number) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    let unresolved: Attempt | undefined
    try {
      if (path !== 'pos/checkout') return await command(path, body, version?.toString())
      const payload = { ...body, payloadVersion: 1 }
      const { resourceId: checkoutId } = await command('pos/prepare', payload)
      unresolved = attempt.parse({ checkoutId, cartId: body.cartId })
      const result = await command(path, payload, undefined, 'post', checkoutId)
      if (result.resourceId !== body.cartId)
        throw Error('Unexpected receipt. Review the checkout before continuing.')
      try {
        const ack = await command('pos/resolve', {
          context: body.context,
          shift: body.shift,
          checkoutId,
          cartId: body.cartId,
          outcome: 'saved',
        })
        if (ack.resourceId !== checkoutId) throw Error('Unexpected acknowledgment.')
        unresolved = undefined
      } catch {
        toast.warning('Sale recorded. Check the register for a pending acknowledgment.')
      }
      return result
    } catch (e) {
      toast.error(message(e))
    } finally {
      // Keep the confirmed preparation visible if the shift refresh also loses its connection.
      const pending = unresolved
      if (pending) {
        client.setQueryData<Awaited<ReturnType<typeof pageOf<Shift>>>>(
          ['register', user.id, 'shifts', activeDrawer],
          (page) =>
            page && {
              ...page,
              results: page.results.map((row) =>
                row.id === body.shift && row.checkouts.length === 0
                  ? { ...row, checkouts: [pending] }
                  : row,
              ),
            },
        )
      }
      await client.invalidateQueries({
        predicate: (q) =>
          ['register', 'stock', 'records', 'choices', 'quote'].includes(String(q.queryKey[0])),
      })
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, run }
}
