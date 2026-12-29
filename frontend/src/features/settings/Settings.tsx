import { Setup } from './Setup'
import { AuditLog } from './AuditLog'
import { Recovery } from '@/offline/RecoveryPanel'
import { env } from '@/config'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData, useSave } from '@/hooks/useData'
import { Tabs, Title } from '@/components/shared/Common'
import { field, pick, nameField, Editor, type Field } from '@/components/forms/Editor'
import { Button } from '@/components/ui/button'
import { Table } from '@/components/tables/Table'
import { change } from '@/types/domain'
import { download } from '@/utils/files'
import { today } from '@/utils/format'
import { Theme } from '@/layouts/AuthLayout'
import { Roles } from './Roles'
import { Hardware } from './Hardware'
const sections: Record<string, Field[]> = {
  Business: [
    nameField,
    field('legalName', 'Legal business name', undefined, true),
    field('address', 'Trading address', undefined, true),
    field('state', 'State'),
    field('image', 'Business logo', 'image', true),
  ],
  GST: [
    field('gstin', 'GSTIN', 'gstin', true),
    pick('taxMode', 'Default GST pricing', ['Inclusive', 'Exclusive']),
  ],
  Invoices: [field('prefix', 'Invoice prefix'), field('footer', 'Print footer', undefined, true)],
  Printers: [
    pick('thermal', 'Receipt width', ['58mm', '80mm']),
    pick('paper', 'Document size', ['A4', 'A5']),
  ],
  Barcode: [{ ...pick('suffix', 'Scanner suffix', ['Enter', 'Tab']), initial: 'Enter' }],
  Payments: [
    field('coupon', 'Coupon code', undefined, true),
    { ...field('discount', 'Coupon discount (%)', 'number'), max: 100 },
    { ...pick('payment', 'Default simulated method', ['Cash', 'Card', 'UPI']), initial: 'Cash' },
  ],
  Notifications: [{ ...pick('alerts', 'Low-stock alerts', ['On', 'Off']), initial: 'On' }],
  Offline: [{ ...pick('sync', 'Synchronization', ['Automatic', 'Manual']), initial: 'Automatic' }],
}
const names = [
  ...Object.keys(sections),
  'Appearance',
  'Users',
  'Permissions',
  'Locations',
  'Hardware',
  'Audit log',
  'Backup',
]
export default function Settings() {
  const d = useData(),
    save = useSave(),
    [tab, set] = useState('Business')
  return (
    <div className="stack">
      <Title name="Settings">
        <Setup />
      </Title>
      <div className="settings-grid">
        <label className="settings-mobile">
          Settings section
          <select value={tab} onChange={(e) => set(e.target.value)}>
            {names.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <Tabs value={tab} set={set} values={names} />
        <section className="panel stack">
          <h2>{tab}</h2>
          {sections[tab] && (
            <Editor
              key={tab}
              embedded
              initial={d.settings[0]}
              title={tab}
              fields={sections[tab]}
              onClose={() => {}}
              submit={(r) => save('Settings saved', change('settings', r))}
            />
          )}
          {tab === 'Appearance' && (
            <div className="row">
              Toggle light / dark mode <Theme />
            </div>
          )}
          {tab === 'Locations' && (
            <div className="row">
              <Link className="link" to="/branches">
                Manage branches
              </Link>
              <Link className="link" to="/warehouses">
                Manage warehouses
              </Link>
            </div>
          )}
          {tab === 'Users' && (
            <>
              <p>
                Manage staff roles and status. Login identities must be provisioned by the backend.
                Development accounts are fixed.
              </p>
              <Link className="link" to="/employees">
                Manage employees
              </Link>
              <Table
                title="Users"
                rows={d.employees}
                cols={[
                  ['name', 'Name'],
                  ['email', 'Email'],
                  ['role', 'Role'],
                  ['status', 'Status'],
                ]}
              />
            </>
          )}
          {tab === 'Permissions' && <Roles />}
          {tab === 'Hardware' && <Hardware />}
          {tab === 'Audit log' && <AuditLog />}
          {tab === 'Backup' && (
            <>
              <p>
                Download a local JSON snapshot containing business and personal information. Keep it
                private. This excludes login credentials and synchronization state. Restore and scheduled
                backups require the backend.
              </p>
              {env.VITE_ENABLE_OFFLINE && <Recovery />}
              <Button
                onClick={() =>
                  download(
                    'workspace-' + today() + '.json',
                    JSON.stringify(d, null, 2),
                    'application/json',
                  )
                }
              >
                Download workspace snapshot
              </Button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
