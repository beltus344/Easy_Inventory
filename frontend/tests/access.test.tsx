// @vitest-environment jsdom
import { it, expect } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { can, home, roles } from '@/constants/access'
import { accounts } from '@/mocks/fixtures/users'
import { Guard } from '@/app/router'
import { useSession } from '@/stores/session'
it('grants distinct role homes and privileges', () => {
  expect(accounts).toHaveLength(roles.length)
  expect(can(accounts[6], 'override')).toBe(false)
  expect(can(accounts[3], 'override')).toBe(true)
  expect(home(accounts[7])).toBe('/me')
})
it.each([
  [null, 'Login'],
  [accounts[6], 'Denied'],
  [accounts[0], 'Authorized'],
] as const)('guards settings for %o', (u, label) => {
  useSession.getState().setUser(u)
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Guard page="settings">Authorized</Guard>} />
        <Route path="/login" element="Login" />
        <Route path="/unauthorized" element="Denied" />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByText(label)).toBeTruthy()
  cleanup()
})
