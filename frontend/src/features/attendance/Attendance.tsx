import { useState } from 'react'
import { toast } from 'sonner'
import { useData, useSave } from '@/hooks/useData'
import { useUser, useSession } from '@/stores/session'
import { Title, Tabs, Metrics } from '@/components/shared/Common'
import { Table } from '@/components/tables/Table'
import { Directory } from '@/components/shared/Directory'
import { Button } from '@/components/ui/button'
import { nameField, field, pick } from '@/components/forms/Editor'
import { change, locations, scoped, total, type Row } from '@/types/domain'
import { message } from '@/api/interceptors'
import { today, timeLabel } from '@/utils/format'
import { can } from '@/constants/access'
import { deviceRecord } from './device'
import { env } from '@/config'
import { punch, attendanceCols } from './time'
export default function Attendance({ self = false }: { self?: boolean }) {
  const u = useUser(),
    d = useData(),
    save = useSave(),
    location = useSession((s) => s.location)
  const [tab, set] = useState('Attendance'),
    [person, choose] = useState(self ? u.id : d.employees[0]?.id)
  const write = can(u, self ? 'write:me' : 'write:attendance')
  const employee = d.employees.find((e) => e.id === person),
    device = d.devices.find((r) => r.id === employee?.device)
  const list = self ? d.attendance.filter((r) => r.employee === u.id) : scoped(d.attendance, location)
  const current = d.attendance.find((r) => r.employee === person && r.date === today())
  async function event(simulated = false) {
    try {
      if (!write || (simulated && (!device || !employee?.code || !env.VITE_ENABLE_HARDWARE_SIMULATION)))
        throw Error('Check permissions and employee device mapping.')
      if (!employee) throw Error('Employee profile missing.')
      const changes = [
        change(
          'attendance',
          punch(
            employee,
            (simulated ? device?.location : location) || device?.location || d.branches[0]?.id,
            simulated ? 'Simulated · ' + device?.name : 'Manual',
            d.attendance,
          ),
        ),
      ]
      if (simulated && device)
        changes.push(
          change('devices', { ...device, last: today() + ' ' + timeLabel(), status: 'Simulated sync' }),
        )
      await save('Attendance recorded', ...changes)
    } catch (e) {
      toast.error(message(e))
    }
  }
  return (
    <div className="stack">
      <Title
        name={self ? 'My workday' : 'Attendance'}
        note={
          self
            ? u.name + ' · ' + (employee?.designation || u.role)
            : '09:00–18:00 IST · Biometric events are simulated.'
        }
      />
      {!self && <Tabs value={tab} set={set} values={['Attendance', 'Devices']} />}
      {tab === 'Devices' ? (
        <Directory
          title="Devices"
          top={<p>Device directory only · Live communication requires the hardware bridge.</p>}
          singular="device"
          resource="devices"
          fields={[
            nameField,
            field('serial', 'Serial number'),
            pick('location', 'Location', locations(d)),
            field('address', 'Device address', undefined, true),
          ]}
          prepare={(r: Row) => deviceRecord(d.devices, r)}
          cols={[
            ['name', 'Name'],
            ['serial', 'Serial number'],
            ['status', 'Sync status'],
            ['last', 'Last event'],
          ]}
          details={(r) => (
            <Table
              title="Mapped employees"
              rows={d.employees.filter((e) => e.device === r.id)}
              cols={[
                ['name', 'Name'],
                ['code', 'Device code'],
              ]}
            />
          )}
        />
      ) : (
        <>
          <div className="panel row between wrap">
            {!self && (
              <select
                className="max-w-xs"
                aria-label="Employee"
                value={person}
                onChange={(e) => choose(e.target.value)}
              >
                {d.employees.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
            <span>
              {today()} · {current?.status || 'Not checked in'}
            </span>
            <div className="row wrap">
              {write && !self && env.VITE_ENABLE_HARDWARE_SIMULATION && (
                <Button
                  variant="outline"
                  disabled={!device || !employee?.code || !!current?.end}
                  title="Map an employee to a device in Employees first"
                  onClick={() => event(true)}
                >
                  Simulate scan
                </Button>
              )}
              <Button disabled={!write || !employee || !!current?.end} onClick={() => event()}>
                {current?.end ? 'Day closed' : current ? 'Check out' : 'Check in'}
              </Button>
            </div>
          </div>
          <Metrics
            items={[
              ['Logged days', list.length],
              ['Hours worked', total(list, 'hours').toFixed(2)],
              ['Late arrivals', list.filter((r) => r.status.includes('Late')).length],
              ['Early departures', list.filter((r) => r.status.includes('Early')).length],
            ]}
          />
          <Table title="Attendance logs" rows={list} cols={attendanceCols} />
        </>
      )}
    </div>
  )
}
