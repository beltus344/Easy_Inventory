import type { Col } from '@/components/tables/Table'
import { record, type Row } from '@/types/domain'
import { today, timeLabel } from '@/utils/format'
export const attendanceCols: Col[] = [
  ['date', 'Date'],
  ['name', 'Employee'],
  ['source', 'Source'],
  ['start', 'Check-in'],
  ['end', 'Check-out'],
  ['hours', 'Hours'],
  ['status', 'Status'],
]
const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3))
export function punch(person: Row, location: string, source: string, logs: Row[], now = new Date()) {
  const previous = logs.find((r) => r.employee === person.id && r.date === today(now)),
    time = timeLabel(now)
  if (person.status !== 'Active') throw Error('Employee is not active.')
  if (previous?.end) throw Error('This workday is already closed.')
  if (!previous)
    return record({
      employee: person.id,
      name: person.name,
      date: today(now),
      location,
      source,
      start: time,
      status: time > '09:00' ? 'Late' : 'On time',
    })
  const elapsed = minutes(time) - minutes(previous.start)
  if (elapsed < 0) throw Error('Check-out must follow check-in.')
  return {
    ...previous,
    end: time,
    hours: (elapsed / 60).toFixed(2),
    status: previous.status + (time < '18:00' ? ' · Early departure' : ''),
  }
}
