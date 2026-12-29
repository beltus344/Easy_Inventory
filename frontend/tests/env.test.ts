import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { expect, it } from 'vitest'
import { config, readEnvironment } from '@/config/env'

function settings(mode: string) {
  return parseEnv(readFileSync('.env.' + mode, 'utf8'))
}

it('ships complete, documented public settings with independent development defaults', () => {
  const development = settings('development')
  expect(settings('example')).toEqual(development)
  expect(readEnvironment(development)).toMatchObject({
    VITE_APP_ENV: 'development',
    VITE_API_BASE_URL: '/api/v1',
    VITE_ENABLE_MOCK_API: true,
    VITE_ENABLE_HARDWARE_SIMULATION: true,
    VITE_ENABLE_OFFLINE: true,
  })
  const readme = readFileSync('README.md', 'utf8')
  for (const key of Object.keys(config.shape)) expect(readme).toContain('|' + key + '|')
})

it('disables mocks and hardware simulation in production while retaining local storage', () => {
  expect(readEnvironment(settings('production'))).toMatchObject({
    VITE_APP_ENV: 'production',
    VITE_ENABLE_MOCK_API: false,
    VITE_ENABLE_HARDWARE_SIMULATION: false,
    VITE_ENABLE_OFFLINE: true,
  })
})

it('allows a public Django origin and excludes unrelated process variables', () => {
  const endpoint = 'https://inventory.example/api/v1/'
  const env = readEnvironment({
    ...settings('production'),
    VITE_API_BASE_URL: endpoint,
    OTHER: 'ignored',
  })
  expect(env.VITE_API_BASE_URL).toBe(endpoint)
  expect(env).not.toHaveProperty('OTHER')
})

it.each([
  ['VITE_ENABLE_OFFLINE', 'yes'],
  ['VITE_API_BASE_URL', 'https://user:private@inventory.example/api/v1'],
  ['VITE_HARDWARE_BRIDGE_URL', 'http://127.0.0.1:8765/?token=private'],
  ['VITE_PRIVATE_KEY', 'private'],
])('rejects invalid %s without printing its value', (key, value) => {
  const parse = () => readEnvironment({ ...settings('development'), [key]: value })
  expect(parse).toThrow(key)
  expect(parse).not.toThrow(value)
})
