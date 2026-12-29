import { resolveAccount, table } from '../state'
import { http, HttpResponse } from 'msw'
import { env } from '@/config'
import { accounts, demoPassword } from '../fixtures/users'
export const root = env.VITE_API_BASE_URL.replace(/\/$/, '')
export const current = () => accounts.find((x) => x.id === sessionStorage.getItem('dev-user'))
const changes = new Map<string, string>()
let reset: { email: string; token: string } | undefined
export const fail = (detail: string, status = 400) => HttpResponse.json({ detail }, { status })
export const authHandlers = [
  http.get(root + '/auth/session/', async () => {
    const u = current()
    const account = u && resolveAccount(u, (await table.get('workspace'))?.data)
    return account ? HttpResponse.json(account) : fail('Sign in required.', 401)
  }),
  http.post(root + '/auth/:action/', async ({ request, params }) => {
    const { email, password, old, token } = (await request.json()) as Record<string, string>
    const user = accounts.find((u) => u.email === email)
    const verify = (id: string, p: string) => p === (changes.get(id) ?? demoPassword)
    switch (params.action) {
      case 'login':
        if (!user || !verify(user.id, password)) return fail('Incorrect email or password.', 401)
        {
          const account = resolveAccount(user, (await table.get('workspace'))?.data)
          if (!account) return fail('Account inactive.', 403)
          sessionStorage.setItem('dev-user', user.id)
          return HttpResponse.json(account)
        }
      case 'logout':
        sessionStorage.removeItem('dev-user')
        break
      case 'forgot':
        if (user) {
          reset = { email, token: crypto.randomUUID() }
          return HttpResponse.json({ token: reset.token })
        }
        break
      case 'reset':
        if (!reset || !user || reset.email !== email || token !== reset.token || password?.length < 8)
          return fail('Invalid or expired reset request.')
        changes.set(user.id, password)
        reset = undefined
        break
      case 'change': {
        const u = current()
        if (!u || !verify(u.id, old) || password?.length < 8) return fail('Check your current password.')
        changes.set(u.id, password)
        break
      }
      default:
        return fail('Unknown action.', 404)
    }
    return HttpResponse.json({ ok: true })
  }),
]
