import type { FrontendEnvironment } from './env'
export function branding(env: FrontendEnvironment) {
  return {
    env,
    name: env.VITE_APP_NAME,
    short_name: env.VITE_APP_SHORT_NAME,
    description: env.VITE_APP_DESCRIPTION,
    tagline: 'Simplify inventory. Streamline business.',
  }
}
