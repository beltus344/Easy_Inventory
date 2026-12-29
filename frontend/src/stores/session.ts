import { create } from 'zustand'
import type { User } from '@/constants/access'
export const registerSite = (id: string) => sessionStorage.getItem('register-site:' + id) || ''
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
  setLocation: (location) =>
    set((state) => {
      if (state.user && location) sessionStorage.setItem('register-site:' + state.user.id, location)
      return { location }
    }),
}))
export const useUser = () => useSession((s) => s.user)!
export function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  localStorage.setItem('theme', dark ? 'dark' : 'light')
}
