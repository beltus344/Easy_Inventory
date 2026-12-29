// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { it, expect } from 'vitest'
import { Table } from '@/components/tables/Table'
import { record } from '@/types/domain'
it('paginates, sorts, and searches', () => {
  render(
    <Table
      title="Stock"
      rows={['Rice', 'Apples'].map((name) => record({ name }))}
      cols={[['name', 'Name']]}
      size={1}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Name' }))
  expect(screen.getByText('Apples')).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Next page'))
  expect(screen.getByText('Rice')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Search Stock'), { target: { value: 'xyz' } })
  expect(screen.getByText('No matching records')).toBeTruthy()
})
it('displays business dates in day-month-year order', () => {
  render(<Table title="Receipts" rows={[record({ date: '2026-12-09' })]} cols={[['date', 'Date']]} />)
  expect(screen.getByText('09 Dec 2026')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Search Receipts'), { target: { value: '09 Dec' } })
  expect(screen.getByText('09 Dec 2026')).toBeTruthy()
})
