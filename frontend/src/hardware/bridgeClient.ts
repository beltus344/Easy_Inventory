import { env } from '@/config'
export const hardware = {
  url: env.VITE_HARDWARE_BRIDGE_URL,
  simulated: env.VITE_ENABLE_HARDWARE_SIMULATION,
}
export function simulate(device: string, label: string) {
  if (!hardware.simulated) throw Error('Hardware simulation is disabled. No bridge connected.')
  return { device, detail: label, mode: 'Simulation', at: new Date().toISOString() }
}
