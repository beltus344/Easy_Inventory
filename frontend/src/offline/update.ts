import { db } from './database'
export function unfinishedWork() {
  return db.transaction(
    'r',
    db.carts,
    db.syncQueue,
    async () =>
      !!(await db.syncQueue.count()) ||
      !!(await db.carts.filter((c) => c.cart.items.length > 0 || !!c.held?.length).first()),
  )
}
