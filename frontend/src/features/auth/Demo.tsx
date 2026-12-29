import { accounts, demoPassword } from '@/mocks/fixtures/users'
import { FlaskConical } from 'lucide-react'
export default function Demo({ fill }: { fill: (email: string, password: string) => void }) {
  return (
    <div className="demo">
      <div className="row">
        <FlaskConical />
        <strong>Development access</strong>
      </div>
      <select
        aria-label="Fill demo credentials"
        defaultValue=""
        onChange={(e) => fill(e.target.value, demoPassword)}
      >
        <option disabled value="">
          Choose a demo role
        </option>
        {accounts.map((u) => (
          <option key={u.id} value={u.email}>
            {u.role}
          </option>
        ))}
      </select>
    </div>
  )
}
