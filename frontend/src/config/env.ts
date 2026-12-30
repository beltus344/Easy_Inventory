import { z } from 'zod'

const flag = z.enum(['true', 'false']).transform((s) => s === 'true')
const publicUrl = z.string().refine((value) => {
  if (!/^https?:\/\/[^/?#\s\\]+(?:\/[^?#\s\\]*)?$/.test(value)) return false
  try {
    const url = new URL(value)
    return !url.username && !url.password
  } catch {
    return false
  }
}, 'Use a public HTTP(S) URL without credentials, a query or a fragment.')

export const config = z.strictObject({
  VITE_APP_NAME: z.literal('Easy Inventory'),
  VITE_APP_SHORT_NAME: z.literal('Easy Inventory'),
  VITE_APP_DESCRIPTION: z.string().trim().min(1),
  VITE_APP_VERSION: z.string().regex(/^\d+\.\d+\.\d+$/),
  VITE_APP_ENV: z.enum(['development', 'production', 'test', 'staging']),
  VITE_API_BASE_URL: z.union([
    z.string().regex(/^\/api\/v[12]\/?$/),
    publicUrl.pipe(z.string().regex(/^https?:\/\/[^/]+\/api\/v[12]\/?$/)),
  ]),
  VITE_ENABLE_MOCK_API: flag,
  VITE_ENABLE_OFFLINE: flag,
  VITE_ENABLE_PWA: flag,
  VITE_ENABLE_HARDWARE_SIMULATION: flag,
  VITE_HARDWARE_BRIDGE_URL: publicUrl,
  VITE_DEFAULT_CURRENCY: z.literal('INR'),
  VITE_DEFAULT_LOCALE: z.literal('en-IN'),
  VITE_DEFAULT_TIMEZONE: z.literal('Asia/Kolkata'),
})

export type FrontendEnvironment = Readonly<z.infer<typeof config>>

// Vite adds built-ins such as DEV and MODE. Validate only public application
// settings, and never echo a potentially sensitive value in startup errors.
export function readEnvironment(source: Record<string, unknown>): FrontendEnvironment {
  const input = Object.fromEntries(Object.entries(source).filter(([key]) => key.startsWith('VITE_')))
  const result = config.safeParse(input)
  if (!result.success) {
    const keys = result.error.issues.flatMap((issue) =>
      issue.code === 'unrecognized_keys' ? issue.keys : [String(issue.path[0])],
    )
    throw new Error('Check the public frontend settings in README.md. Invalid keys: ' + keys.join(', '))
  }
  return Object.freeze(result.data)
}
