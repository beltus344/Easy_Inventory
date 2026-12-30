import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { foundation } from '@/api/client'
import { message } from '@/api/interceptors'
import { AuthLayout } from '@/layouts/AuthLayout'
import { Button } from '@/components/ui/button'
import { SetupWizard } from './Setup'

export default function Installer() {
  const navigate = useNavigate()
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const { data, isError, refetch } = useQuery({
    queryKey: ['installation'],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      (await foundation.get<{ complete: boolean; claimed: boolean }>('installation/status/')).data,
  })
  return (
    <AuthLayout>
      <div className="auth-form">
        <h1>Business setup</h1>
        {isError ? (
          <p role="alert">Setup is unavailable. Check the server and reload.</p>
        ) : !data ? (
          <p>Checking installation…</p>
        ) : data.complete ? (
          <p>Installation complete. Sign in with your assigned account.</p>
        ) : data.claimed ? (
          <SetupWizard
            complete={async ({ id: _id, date: _date, ...values }, password) => {
              await foundation.post('installation/complete/', { ...values, password })
              toast.success('Business created. Sign in as the owner.')
              navigate('/login', { replace: true })
              return true
            }}
          />
        ) : (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const token = new FormData(form).get('code')
              lock(true)
              fail('')
              try {
                await foundation.post('installation/claim/', { token })
                form.reset()
                await refetch()
              } catch (e) {
                fail(message(e))
              } finally {
                lock(false)
              }
            }}
          >
            <p>Enter the single-use code issued by your installation operator.</p>
            <label>
              Activation code
              <input name="code" type="password" autoComplete="off" required />
            </label>
            {error && <p role="alert">{error}</p>}
            <Button disabled={busy}>Continue setup</Button>
          </form>
        )}
        <Link className="link" to="/login">
          Back to sign in
        </Link>
      </div>
    </AuthLayout>
  )
}
