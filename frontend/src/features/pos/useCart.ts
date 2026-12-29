import { useState, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { env } from '@/config'
import { db } from '@/offline/database'
import type { CartState } from '@/offline/types'
import { message } from '@/api/interceptors'
import { type Cart, emptyCart } from '../taxation/calculation'
export function useCart(key: string, taxMode: string, kind: string) {
  const [state, render] = useState<CartState>(() => ({
    id: key,
    cart: emptyCart(taxMode, kind),
    held: [],
  }))
  const latest = useRef(state)
  const [failure, fail] = useState('')
  const [ready, setReady] = useState(!env.VITE_ENABLE_OFFLINE)
  useEffect(() => {
    if (!env.VITE_ENABLE_OFFLINE) return
    let active = true
    db.carts
      .get(key)
      .then((s) => {
        if (active) {
          if (s) {
            latest.current = s
            render(s)
          }
          setReady(true)
        }
      })
      .catch((e) => {
        if (active) fail(message(e))
      })
    return () => {
      active = false
    }
  }, [key])
  function patch(values: Partial<CartState>) {
    const next = { ...latest.current, ...values }
    latest.current = next
    render(next)
    if (env.VITE_ENABLE_OFFLINE)
      void db.carts.put(next).catch((e) => toast.error('Cart persistence failed. ' + message(e)))
  }
  return {
    current: () => latest.current.cart,
    ready,
    failure,
    key,
    ...state,
    set: (cart: Cart) => patch({ cart }),
    hold: () => patch({ held: [...state.held, state.cart], cart: emptyCart(taxMode, kind) }),
    resume: (cart: Cart) =>
      patch({
        held: [
          ...state.held.filter((h) => h.id !== cart.id),
          ...(state.cart.items.length ? [state.cart] : []),
        ],
        cart,
      }),
    clear: () => patch({ cart: emptyCart(taxMode, kind) }),
  }
}
