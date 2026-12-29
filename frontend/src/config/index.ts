import { branding } from './branding'
import { readEnvironment } from './env'

const settings = readEnvironment(import.meta.env)
export const env = import.meta.env.PROD
  ? Object.freeze({ ...settings, VITE_ENABLE_MOCK_API: false, VITE_ENABLE_HARDWARE_SIMULATION: false })
  : settings
export const brand = branding(env)
export const mock = import.meta.env.DEV && env.VITE_APP_ENV === 'development' && env.VITE_ENABLE_MOCK_API
