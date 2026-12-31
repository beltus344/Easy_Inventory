import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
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
export const shift = till.extend({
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
export const returned = request.extend({ total: amount, sale: id, condition: text, settlement: text })
export const payment = z.object({
  id,
  sale: id,
  amount,
  allocated: amount,
  method: text,
  status: text,
  reference: text,
})
export const refund = z.object({ id, sale: id, amount, request: id })
export const receipt = z.object({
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
export function useRegisterCommand() {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const command = useCommand()
  async function run(path: string, body: Record<string, unknown>, version?: number) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      return await command(path, body, version?.toString())
    } catch (e) {
      toast.error(message(e))
    } finally {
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
