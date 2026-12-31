import { db } from './database'
export function unfinishedWork() {
  return db.transaction(
    'r',
    db.carts,
    db.grants,
    db.journal,
    db.syncQueue,
    async () =>
      !!(await db.grants.filter((g) => !g.closed && !g.sealId).first()) ||
      !!(await db.journal.filter((j) => j.status !== 'accepted').first()) ||
      !!(await db.syncQueue.count()) ||
      !!(await db.carts.filter((c) => c.cart.items.length > 0 || !!c.held?.length).first()),
  )
}
