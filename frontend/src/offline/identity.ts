// A terminal is one browser profile on one origin. This identifier grants no permissions.
let cached = ''
export function rememberTerminal(id: string) {
  cached = id
}
export function terminalId() {
  if (cached) return cached
  if (typeof window === 'undefined') return 'test-terminal'
  const key = 'easy-terminal'
  const existing = window.localStorage.getItem(key)
  if (existing) return (cached = existing)
  const id = crypto.randomUUID()
  window.localStorage.setItem(key, id)
  return (cached = id)
}
