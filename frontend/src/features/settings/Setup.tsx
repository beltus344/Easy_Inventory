import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Editor, field, pick, type Field } from '@/components/forms/Editor'
import { change, record, type Data, type Row } from '@/types/domain'
import { useData, useSave } from '@/hooks/useData'
import { useSession, useUser } from '@/stores/session'
import { terminalId } from '@/offline/identity'
import { can } from '@/constants/access'
import { message } from '@/api/interceptors'
import { mock } from '@/config'

const steps: [string, Field[]][] = [
  [
    'Business identity',
    [
      field('legalName', 'Legal business name'),
      field('name', 'Display name'),
      pick('businessType', 'Business type', [
        'Retail',
        'Supermarket',
        'Wholesale',
        'Warehouse',
        'Restaurant',
        'Cafe',
        'Hotel',
        'Other',
      ]),
      field('image', 'Business logo', 'image', true),
      field('address', 'Address'),
      field('phone', 'Business phone', 'tel'),
      field('email', 'Business email', 'email'),
    ],
  ],
  [
    'Tax and locale',
    [
      pick('registration', 'GST registration', ['Registered', 'Unregistered']),
      field('gstin', 'GSTIN', 'gstin', true),
      field('state', 'State'),
      field('yearStart', 'Financial year starts', 'date'),
      pick('currency', 'Currency', ['INR']),
      pick('zone', 'Timezone', ['Asia/Kolkata']),
      pick('taxMode', 'Default pricing', ['Inclusive', 'Exclusive']),
    ],
  ],
  [
    'First location',
    [
      field('branchName', 'New branch name'),
      field('city', 'City'),
      field('warehouseName', 'New warehouse name'),
      field('terminalName', 'POS terminal name'),
    ],
  ],
  [
    'Documents and payment',
    [
      pick('payment', mock ? 'Preferred simulated method' : 'Preferred payment method', [
        'Cash',
        'UPI',
        'Card',
      ]),
      field('prefix', 'Provisional reference prefix'),
      pick('thermal', 'Thermal receipt', ['58mm', '80mm']),
      pick('paper', 'Invoice paper', ['A4', 'A5']),
      field('footer', 'Print footer', undefined, true),
    ],
  ],
  [
    'Owner contact',
    [
      field('ownerName', mock ? 'Proposed owner' : 'Owner name'),
      field('ownerEmail', 'Owner email', 'email'),
    ],
  ],
]
export function installationChanges(d: Data, values: Row, actor: string) {
  const b = d.settings[0]
  if (b.setup === 'Complete') throw Error('Installation setup is already complete.')
  if ((values.registration === 'Registered') !== !!values.gstin)
    throw Error('Provide GSTIN only for a registered business.')
  if (
    d.branches.some((r) => r.name.toLowerCase() === values.branchName.toLowerCase()) ||
    d.warehouses.some((r) => r.name.toLowerCase() === values.warehouseName.toLowerCase())
  )
    throw Error('Choose unused location names.')
  const branch = record({
    name: values.branchName,
    city: values.city,
    state: values.state,
    address: values.address,
    gstin: values.gstin,
  })
  const warehouse = record({
    name: values.warehouseName,
    branch: branch.id,
    city: values.city,
    state: values.state,
  })
  return [
    change('branches', branch),
    change('warehouses', warehouse),
    change('settings', {
      ...b,
      ...Object.fromEntries(
        steps.flatMap(([, fields]) => fields.map((f) => [f.key, values[f.key] || ''])),
      ),
      id: b.id,
      date: b.date,
      initialBranch: branch.id,
      initialWarehouse: warehouse.id,
      initialTerminal: terminalId(),
      setup: 'Complete',
      setupBy: actor,
    }),
  ]
}
export function Setup() {
  const d = useData(),
    user = useUser(),
    save = useSave(),
    b = d.settings[0]
  if (!mock || !can(user, 'write:settings')) return null
  if (b.setup === 'Complete') return <p role="status">Mock setup complete · {b.terminalName}</p>
  return (
    <SetupWizard
      initial={b}
      revision={d.revision}
      complete={async (draft) => {
        const changes = installationChanges(d, draft, user.id)
        if (!(await save('Mock installation configured', ...changes))) return false
        useSession.getState().setLocation(changes[0].row.id)
        return true
      }}
    />
  )
}

export function SetupWizard({
  initial: b,
  revision,
  complete,
}: {
  initial?: Row
  revision?: number
  complete: (draft: Row, password: string) => Promise<boolean>
}) {
  const [startRevision, setRevision] = useState(revision)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [params] = useSearchParams()
  const [step, set] = useState(!mock || params.has('setup') ? 0 : -1)
  const [draft, edit] = useState(() =>
    record({
      currency: 'INR',
      zone: 'Asia/Kolkata',
      taxMode: 'Inclusive',
      payment: 'Cash',
      thermal: '80mm',
      paper: 'A4',
      businessType: 'Retail',
      ...b,
    }),
  )
  const [error, fail] = useState(''),
    [busy, lock] = useState(false)
  function close() {
    setPassword('')
    setConfirm('')
    set(-1)
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          edit({ ...draft, ...b })
          setRevision(revision)
          set(0)
        }}
      >
        Set up business
      </Button>
      {step >= 0 && (
        <Dialog wide title={'Installation setup · ' + (step + 1) + ' of 6'} onClose={close}>
          <div className="stack">
            <p>
              {mock
                ? 'Private development setup · Existing stock, users and sites are preserved. Owner details are a proposal only.'
                : 'Private installation · This creates the business and its first owner.'}
            </p>
            {step < steps.length ? (
              <>
                <h3>{steps[step][0]}</h3>
                <Editor
                  embedded
                  key={step}
                  title={steps[step][0]}
                  fields={steps[step][1]}
                  initial={draft}
                  onClose={() => {}}
                  submit={async (r) => {
                    if (step === 1 && (r.registration === 'Registered') !== !!r.gstin)
                      throw Error('Registered businesses require a GSTIN. Otherwise leave GSTIN blank.')
                    edit(r)
                    set(step + 1)
                    return true
                  }}
                />
              </>
            ) : (
              <>
                <h3>Review and finish</h3>
                <p>
                  {draft.name} · {draft.legalName} · {draft.businessType}
                </p>
                <p>
                  {draft.address} · {draft.city} · {draft.state} · {draft.phone} · {draft.email}
                </p>
                <p>
                  {draft.registration} {draft.gstin} · {draft.yearStart} · INR · Asia/Kolkata
                </p>
                <p>
                  New locations · {draft.branchName} / {draft.warehouseName} · {draft.terminalName}
                </p>
                <p>
                  {draft.payment} · {draft.thermal} · {draft.paper} · {draft.prefix}
                </p>
                <p>
                  Owner · {draft.ownerName} · {draft.ownerEmail}
                  {mock && '. No account or password will be created.'}
                </p>
                {!mock && (
                  <>
                    <label>
                      Owner password
                      <input
                        autoComplete="new-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </label>
                    <label>
                      Confirm password
                      <input
                        autoComplete="new-password"
                        type="password"
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                      />
                    </label>
                  </>
                )}
                {error && <p role="alert">{error}</p>}
                <Button
                  disabled={busy}
                  onClick={async () => {
                    lock(true)
                    try {
                      if (startRevision !== revision)
                        throw Error('Workspace changed. Reload before setup.')
                      if (!mock && (!password || password !== confirm))
                        throw Error('Enter matching passwords.')
                      if (await complete(draft, password)) close()
                    } catch (e) {
                      fail(message(e))
                    } finally {
                      lock(false)
                    }
                  }}
                >
                  {mock ? 'Complete mock setup' : 'Create business and owner'}
                </Button>
              </>
            )}
            {step > 0 && (
              <Button disabled={busy} variant="outline" onClick={() => set(step - 1)}>
                Back
              </Button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
