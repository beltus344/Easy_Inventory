import { codes } from '../products/catalog'
import { locations, type Data, type Row } from '@/types/domain'
export function scanProduct(products: Row[], raw: string): Row {
  const value = raw.trim()
  const exact = products.filter((p) => p.status === 'Active' && codes(p).includes(value))
  if (exact.length > 1)
    throw Error('Duplicate barcode. Select the correct SKU manually and correct the catalog.')
  if (!value || !exact.length) throw Error('No exact barcode. Check the scan or select a product below.')
  return exact[0]
}
export function sellingSite(d: Data, id: string) {
  const matches = locations(d).filter((s) => s.id === id)
  if (matches.length !== 1) return undefined
  const warehouse = d.warehouses.find((w) => w.id === id)
  if (warehouse && !d.branches.some((b) => b.id === warehouse.branch)) return undefined
  return matches[0]
}

export function registerShortcuts(
  input: { current: HTMLInputElement | null },
  clear: () => void,
  checkout: () => void,
) {
  function shortcut(e: KeyboardEvent) {
    if (document.querySelector('[role=dialog]')) return
    if (e.key === 'Escape') {
      clear()
      input.current?.focus()
    }
    if (e.key === 'F2') {
      e.preventDefault()
      input.current?.focus()
    }
    if (e.key === 'F4') {
      e.preventDefault()
      checkout()
    }
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)
    )
      input.current?.focus()
  }
  window.addEventListener('keydown', shortcut)
  return () => window.removeEventListener('keydown', shortcut)
}
