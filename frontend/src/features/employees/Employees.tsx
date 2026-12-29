import { Directory } from '@/components/shared/Directory'
import { Table } from '@/components/tables/Table'
import { field, pick, nameField } from '@/components/forms/Editor'
import { useUser } from '@/stores/session'
import { checkMapping } from '../attendance/device'
import { roles, can } from '@/constants/access'
import { useData } from '@/hooks/useData'
import { attendanceCols } from '../attendance/time'
export default function Employees() {
  const d = useData(),
    user = useUser()
  return (
    <Directory
      title="Employees"
      singular="employee"
      resource="employees"
      fields={[
        nameField,
        field('email', 'Email', 'email'),
        field('phone', 'Phone', 'tel', true),
        field('department', 'Department'),
        field('designation', 'Designation'),
        pick('role', 'Role', can(user, 'write:settings') ? [...roles] : ['Employee']),
        pick('status', 'Status', ['Active', 'On leave', 'Inactive']),
        pick('device', 'Biometric device', d.devices, true),
        field('code', 'Device employee code', undefined, true),
      ]}
      cols={[
        ['name', 'Employee'],
        ['department', 'Department'],
        ['designation', 'Designation'],
        ['role', 'Role'],
        ['status', 'Status'],
      ]}
      prepare={(r) => {
        checkMapping(d.employees, r)
        if (d.employees.some((x) => x.id !== r.id && x.email === r.email))
          throw Error('Email already assigned.')
        return r
      }}
      details={(r) => (
        <Table
          title="Attendance history"
          rows={d.attendance.filter((a) => a.employee === r.id)}
          cols={attendanceCols}
        />
      )}
    />
  )
}
