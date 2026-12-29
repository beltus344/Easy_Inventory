import type { Sale } from '@/features/sales/transactions'
import type { Cart } from '@/features/taxation/calculation'
export type QueueItem = Sale & {
  id: string
  operator: string
  terminal: string
  installation: string
  location: string
  branch: string
  warehouse: string
  shift: string
  lease?: string
  until?: number
  status: 'syncing' | 'review' | 'pending' | 'conflict' | 'failed'
  attempts: number
  next: number
  error: string
  created: number
}
export type CartState = { id: string; cart: Cart; held: Cart[] }
export type SyncLog = {
  installation?: string
  terminal?: string
  transaction?: string
  ack?: boolean
  id: string
  operator: string
  date: string
  message: string
}
export type Acknowledgment = { accepted: string; workspace: import('@/types/domain').Data }
