import { db } from './database'
import { env } from '@/config'
import { terminalId, rememberTerminal } from './identity'

export async function prepareTerminal() {
  await db.open()
  await db.transaction('rw', db.terminalSettings, async () => {
    const existing = await db.terminalSettings.get('terminal')
    if (existing) rememberTerminal(existing.value)
    else await db.terminalSettings.put({ id: 'terminal', value: terminalId() })
  })
}
export async function clearCatalog() {
  if (!env.VITE_ENABLE_OFFLINE) return
  const caches = [
    db.customers,
    db.products,
    db.categories,
    db.productVariants,
    db.priceLists,
    db.posShifts,
    db.taxRates,
  ]
  await db.transaction('rw', [...caches, db.terminalSettings], async () => {
    for (const table of caches) await table.clear()
    await db.terminalSettings.delete('business')
  })
}
