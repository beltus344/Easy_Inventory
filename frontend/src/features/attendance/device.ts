import type { Row } from '@/types/domain'
export function deviceRecord(devices: Row[], r: Row) {
  if (
    !r.serial.trim() ||
    devices.some((d) => d.id !== r.id && d.serial.trim().toLowerCase() === r.serial.trim().toLowerCase())
  )
    throw Error('Use a unique device serial number.')
  return { ...r, status: r.status || 'Not synced' }
}
export function checkMapping(staff: Row[], r: Row) {
  if (r.device && !r.code) throw Error('Enter a device employee code.')
  if (!r.device && r.code) throw Error('Choose the associated device.')
  if (r.device && staff.some((e) => e.id !== r.id && e.device === r.device && e.code === r.code))
    throw Error('Device code already mapped.')
}
