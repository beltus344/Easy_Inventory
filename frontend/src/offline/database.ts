import type { Profile, Item, Entry } from './pilot'
import { terminalId } from './identity'
import Dexie, { type Table } from 'dexie'
import type { Row } from '@/types/domain'
import type { CartState, QueueItem, SyncLog } from './types'
export class InventoryDatabase extends Dexie {
  declare products: Table<Row, string>
  declare categories: Table<Row, string>
  declare productVariants: Table<Row, string>
  declare stockBalances: Table<Row, string>
  declare customers: Table<Row, string>
  declare taxRates: Table<Row, string>
  declare priceLists: Table<Row, string>
  declare posShifts: Table<Row, string>
  declare carts: Table<CartState, string>
  declare sales: Table<Row, string>
  declare payments: Table<Row, string>
  declare syncQueue: Table<QueueItem, string>
  declare syncLogs: Table<SyncLog, string>
  declare terminalSettings: Table<{ id: string; value: string }, string>
  declare invoiceSequences: Table<{ id: string; value: number }, string>
  declare grants: Table<Profile, string>
  declare allowances: Table<Item, string>
  declare journal: Table<Entry, string>
  constructor(name = 'EasyInventoryDB', version: 2 | 3 = 3) {
    super(name)
    this.version(1).stores({
      products: 'id,sku,barcode',
      categories: 'id',
      productVariants: 'id,parent',
      stockBalances: 'id,[location+product]',
      customers: 'id',
      taxRates: 'id',
      priceLists: 'id',
      carts: 'id',
      sales: 'id,operator,location,date',
      payments: 'id,document',
      posShifts: 'id,operator,location',
      syncQueue: 'id,operator,status,next,created',
      syncLogs: 'id,operator,date',
      terminalSettings: 'id',
      invoiceSequences: 'id',
    })
    this.version(2)
      .stores({
        syncQueue: 'id,operator,status,next,created,[installation+terminal+operator],shift,until',
        syncLogs: 'id,operator,date,[operator+date]',
      })
      .upgrade(async (tx) => {
        const cached = await tx.table('terminalSettings').get('business')
        const settings = cached ? JSON.parse(cached.value) : {}
        await tx
          .table<QueueItem, string>('syncQueue')
          .toCollection()
          .modify((item) => {
            const sale = item.sale
            item.installation ||= settings.installation || settings.id || 'business'
            item.terminal ||= sale.terminal || terminalId()
            item.location ||= sale.location
            item.shift ||= sale.shift || ''
            item.branch ||= ''
            item.warehouse ||= ''
          })
      })
    if (version === 3)
      this.version(3).stores({
        grants: 'grant,shift,operator',
        allowances: 'allowance,grant,[grant+sku],*barcodes',
        journal: 'id,grant,&[grant+sequence],[grant+status],next',
      })
  }
}
export const db = new InventoryDatabase()
