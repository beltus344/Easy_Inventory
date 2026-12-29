import { create } from 'zustand'
import type { User } from '@/constants/access'
interface State {
  user: User | null
  location: string
  online: boolean
  setUser: (u: User | null) => void
  setLocation: (id: string) => void
}
export const useSession = create<State>((set) => ({
  user: null,
  location: '',
  online: navigator.onLine,
  setUser: (user) => set({ user, location: '' }),
  setLocation: (location) => set({ location }),
}))
export const useUser = () => useSession((s) => s.user)!
export function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
}
