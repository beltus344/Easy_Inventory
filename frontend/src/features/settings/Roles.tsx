import { useState } from 'react'
import { roles, matrix, type Role, type Permission } from '@/constants/access'
import { navigation, paths } from '@/app/navigation'
import { useSave, useData } from '@/hooks/useData'
import { Button } from '@/components/ui/button'
import { change } from '@/types/domain'
export function Roles() {
  const [role, choose] = useState<Role>('Cashier')
  const d = useData(),
    save = useSave(),
    settings = d.settings[0]
  const configured = (r: Role): Permission[] =>
    settings['role-' + r] ? JSON.parse(settings['role-' + r]) : matrix[r]
  const [grants, set] = useState<Permission[]>(() => configured(role))
  function toggle(key: Permission) {
    set(
      grants.includes(key)
        ? grants.filter((x) => x !== key && x !== 'write:' + key)
        : [...grants, key, ...matrix[role].filter((p) => p === 'write:' + key)],
    )
  }
  return (
    <section className="stack">
      <p>
        Updates take effect at sign-in. Super Admin and employee self-service access are fixed. Django
        must independently enforce permissions.
      </p>
      <select
        aria-label="Role"
        value={role}
        onChange={(e) => {
          const r = e.target.value as Role
          choose(r)
          set(configured(r))
        }}
      >
        {roles.map((r) => (
          <option key={r}>{r}</option>
        ))}
      </select>
      {paths
        .filter((p) => matrix[role].includes(p))
        .map((p) => (
          <div className="row between" key={p}>
            <label className="check">
              <input
                type="checkbox"
                checked={grants.includes(p)}
                disabled={
                  ['Super Admin', 'Employee'].includes(role) || ['dashboard', 'profile'].includes(p)
                }
                onChange={() => toggle(p)}
              />
              {navigation[p][0]}
            </label>
            {!['pos', 'settings', 'sales', 'attendance'].includes(p) &&
              matrix[role].includes(('write:' + p) as Permission) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={grants.includes(('write:' + p) as Permission)}
                    disabled={['Super Admin', 'Employee'].includes(role) || !grants.includes(p)}
                    onChange={() => toggle(('write:' + p) as Permission)}
                  />
                  Edit
                </label>
              )}
          </div>
        ))}
      {!['Super Admin', 'Employee'].includes(role) && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={grants.includes('override')}
              onChange={() => toggle('override')}
            />
            Price override
          </label>
          <div className="row">
            <Button variant="outline" onClick={() => set(matrix[role])}>
              Restore defaults
            </Button>
            <Button
              onClick={() =>
                save(
                  'Permissions saved',
                  change('settings', { ...settings, ['role-' + role]: JSON.stringify(grants) }),
                )
              }
            >
              Save permissions
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
