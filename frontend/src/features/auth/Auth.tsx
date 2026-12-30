import { sessionUser } from '@/api/contracts'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { lazy, Suspense, useState } from 'react'
import { ArrowRight, Mail, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AuthLayout } from '@/layouts/AuthLayout'
import { Button } from '@/components/ui/button'
import { useSession } from '@/stores/session'
import { home, type User } from '@/constants/access'
import { api } from '@/api/client'
import { authPath } from '@/api/endpoints'
import { message } from '@/api/interceptors'
import { brand, mock } from '@/config'
const Demo = import.meta.env.DEV ? lazy(() => import('./Demo')) : null
const titles = {
  login: 'Welcome back',
  forgot: 'Forgot password?',
  reset: 'Reset password',
  change: 'Change password',
}
type Mode = keyof typeof titles
export default function Auth({ mode = 'login' }: { mode?: Mode }) {
  const login = mode === 'login',
    forgot = mode === 'forgot',
    change = mode === 'change'
  const emailKey = mock ? 'saved-email' : 'connected-email'
  const [visible, toggle] = useState(false)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user, setUser, online } = useSession()
  const schema = z.object({
    email: z.email('Enter a valid email address.'),
    password: z
      .string()
      .min(forgot ? 0 : login ? 1 : 8, login ? 'Enter your password.' : 'Use at least 8 characters.'),
    old: z.string().min(change ? 1 : 0, 'Enter your current password.'),
    token: z.string().min(mode === 'reset' ? 1 : 0, 'Enter the token from your reset link.'),
    remember: z.boolean(),
  })
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      email: user?.email ?? (mock ? params.get('email') : null) ?? localStorage.getItem(emailKey) ?? '',
      token: mock ? (params.get('token') ?? '') : '',
      password: '',
      old: '',
      remember: !!localStorage.getItem(emailKey),
    },
  })
  const form = (
    <form
      className="auth-form"
      onSubmit={handleSubmit(async (values) => {
        try {
          const { data } = await api.post<User & { token?: string }>(authPath(mode), values)
          if (login) {
            const identity = sessionUser(data, !mock)
            if (values.remember) localStorage.setItem(emailKey, values.email)
            else localStorage.removeItem(emailKey)
            setUser(identity)
            navigate(home(identity), { replace: true })
            toast.success('Signed in')
          } else if (forgot) {
            toast.info(
              mock
                ? 'If the account exists, follow the reset link.'
                : 'If the account exists, check your email for a reset code.',
            )
            navigate(
              mock && data.token
                ? '/reset-password?' + new URLSearchParams({ email: values.email, token: data.token })
                : mock
                  ? '/login'
                  : '/reset-password',
            )
          } else {
            toast.success(mock ? 'Demo password updated until reload.' : 'Password updated.')
            reset()
            if (!change) navigate('/login')
          }
        } catch (e) {
          setError('root', { message: message(e) })
        }
      })}
      noValidate
    >
      <div>
        <h1>{titles[mode]}</h1>
        <p>
          {login
            ? 'Sign in to your ' + brand.name + ' account.'
            : forgot
              ? 'Enter your account email to request a password reset.'
              : 'Choose a password of at least 8 characters.'}
        </p>
      </div>
      {!online && !change && (
        <p role="status" className="tag">
          Offline · Reconnect to access your account.
        </p>
      )}
      {!change && (
        <label>
          Email address
          <div className="with-icon">
            <Mail />
            <input
              autoComplete="username"
              type="email"
              placeholder="you@company.com"
              {...register('email')}
            />
          </div>
        </label>
      )}
      {change && (
        <label>
          Current password
          <input autoComplete="current-password" type="password" {...register('old')} />
        </label>
      )}
      {mode === 'reset' && (
        <label>
          Reset token
          <input type={mock ? 'text' : 'password'} autoComplete="off" {...register('token')} />
        </label>
      )}
      {!forgot && (
        <div>
          <label htmlFor="pwd">{login ? 'Password' : 'New password'}</label>
          <div className="with-icon mt-2">
            <LockKeyhole />
            <input
              id="pwd"
              type={visible ? 'text' : 'password'}
              autoComplete={login ? 'current-password' : 'new-password'}
              placeholder="Enter your password"
              {...register('password')}
            />
            <Button
              size="icon"
              variant="ghost"
              type="button"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => toggle(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
        </div>
      )}
      {login && (
        <div className="row between">
          <label className="check">
            <input type="checkbox" {...register('remember')} />
            Remember email
          </label>
          <Link className="link" to="/forgot-password">
            Forgot password?
          </Link>
        </div>
      )}
      {Object.values(errors).map((e) => (
        <span role="alert" key={e.message} className="error">
          {e.message}
        </span>
      ))}
      <Button size="lg" disabled={isSubmitting}>
        {isSubmitting
          ? 'Please wait…'
          : login
            ? 'Sign in'
            : forgot
              ? mock
                ? 'Send reset link'
                : 'Send reset code'
              : 'Update password'}
        <ArrowRight />
      </Button>
      {!login && !change && (
        <Link className="link text-center" to="/login">
          Back to sign in
        </Link>
      )}
      {Demo && mock && login && (
        <Suspense>
          <Demo
            fill={(e, p) => {
              setValue('email', e)
              setValue('password', p)
            }}
          />
        </Suspense>
      )}
    </form>
  )
  if (change)
    return (
      <div className="stack">
        <div className="panel">
          <h2>{user?.name}</h2>
          <p>
            {user?.email} · {user?.role}
          </p>
        </div>
        <div className="panel max-w-lg">{form}</div>
      </div>
    )
  return <AuthLayout>{form}</AuthLayout>
}
