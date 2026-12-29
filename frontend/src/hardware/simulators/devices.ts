import { simulate } from '../bridgeClient'
import { drawer } from '../cashDrawer'
import { scan } from '../barcode'
export const simulators = {
  'Cash drawer': drawer,
  'Barcode scanner': () => simulate('Scanner', scan('8901234567100').value),
  'Weighing scale': () => simulate('Scale', '1.25 kg'),
  'Thermal printer': () => simulate('Thermal printer', 'Receipt test'),
  'Document printer': () => simulate('A4 / A5 printer', 'Page test'),
  'Biometric device': () => simulate('Biometric device', 'Test event · no attendance change'),
}
