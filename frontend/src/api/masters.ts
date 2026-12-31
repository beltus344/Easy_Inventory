import { useRef } from 'react'
import { isAxiosError } from 'axios'
import { z } from 'zod'
import { foundation } from './client'
import { record, type Row } from '@/types/domain'

export const endpoints = {
  Products: 'products',
  Categories: 'categories',
  Brands: 'catalog/brands',
  Units: 'catalog/units',
  'Tax classes': 'catalog/tax-classes',
  Customers: 'customers',
  Suppliers: 'suppliers',
} as const
export type DirectoryName = keyof typeof endpoints
const scalar = z.union([z.string(), z.boolean(), z.number(), z.null()])
const entry = z
  .object({
    id: z.uuid(),
    version: z.int().positive(),
    active: z.boolean(),
    barcodes: z.array(z.string()).optional(),
  })
  .catchall(scalar)
const page = z.object({
  results: z.array(entry),
  count: z.int().nonnegative(),
  next: z.string().nullable(),
})
export async function list(
  name: DirectoryName,
  params: Record<string, string | number>,
  signal?: AbortSignal,
) {
  const response = await foundation.get(endpoints[name] + '/', { params, signal })
  const data = page.parse(response.data)
  const rows = data.results.map(({ barcodes, ...rest }) => {
    const values = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [key, value == null ? '' : String(value)]),
    )
    return record(
      {
        ...values,
        name: values.name || values.code,
        status: rest.active ? 'Active' : 'Archived',
        barcode: barcodes?.[0] ?? '',
        otherCodes: barcodes?.slice(1).join(', ') || '',
      },
      rest.id,
    )
  })
  return { rows, count: data.count, next: !!data.next }
}

export async function options(name: DirectoryName, signal: AbortSignal) {
  const rows: Row[] = []
  for (let page = 1; ; page++) {
    const response = await list(name, { page, page_size: 100 }, signal)
    rows.push(...response.rows)
    if (!response.next) return rows
  }
}

const outcome = z.object({
  commandId: z.uuid(),
  resourceId: z.uuid(),
  version: z.number(),
  status: z.literal('saved'),
})
export function useCommand() {
  const pending = useRef(new Map<string, string>())
  return async (
    path: string,
    payload: Record<string, unknown>,
    version?: string,
    method: 'post' | 'patch' | 'put' = 'post',
    checkoutId?: string,
  ) => {
    const fingerprint = JSON.stringify([method, path, version, payload])
    const commandId = checkoutId ?? pending.current.get(fingerprint) ?? crypto.randomUUID()
    if (!checkoutId) pending.current.set(fingerprint, commandId)
    try {
      const response = await foundation.request({
        method,
        url: path + '/',
        data: { ...payload, commandId },
        headers: { 'Idempotency-Key': commandId, ...(version ? { 'If-Match': version } : {}) },
      })
      const result = outcome.parse(response.data)
      if (result.commandId !== commandId) throw Error('Unconfirmed result. Retry with the same details.')
      pending.current.delete(fingerprint)
      return result
    } catch (error) {
      if (
        isAxiosError(error) &&
        (!error.response || error.response.status >= 500) &&
        /^(pos|shifts|returns)\//.test(path)
      ) {
        const status = await foundation.get('commands/' + commandId + '/').catch(() => null)
        if (checkoutId && status?.data?.operation !== 'pos.checkout')
          throw Error('Checkout unconfirmed. Check the register before taking another payment.')
        if (status?.data?.id === commandId && status.data.state === 'saved') {
          const result = outcome.parse(status.data.result)
          if (result.commandId === commandId) {
            pending.current.delete(fingerprint)
            return result
          }
        }
        if (status?.data?.id === commandId && status.data.state === 'conflict') {
          pending.current.delete(fingerprint)
          throw Error(status.data.result?.detail || 'Transaction conflicted. Refresh the register.')
        }
        throw Error(
          'Result unconfirmed. Check register history before changing the transaction. Retry unchanged to reuse its identifier.',
        )
      }
      if (isAxiosError(error) && error.response && error.response.status < 500)
        pending.current.delete(fingerprint)
      throw error
    }
  }
}
