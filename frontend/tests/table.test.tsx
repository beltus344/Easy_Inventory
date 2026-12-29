// @vitest-environment jsdom
import { render, screen, fireEvent, within } from '@testing-library/react'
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
it('shows renamed records when the previous exact filter option disappears', () => {
  const table = (name: string) => (
    <Table title="Branches" rows={[record({ name }, 'b2')]} cols={[['name', 'Name']]} />
  )
  const view = render(table('Koramangala'))
  const section = within(view.container)
  fireEvent.change(section.getByLabelText('Filter column'), { target: { value: 'name' } })
  const select = section.getByLabelText<HTMLSelectElement>('Filter value')
  fireEvent.change(select, { target: { value: 'Koramangala' } })
  view.rerender(table('South branch'))
  expect(select.value).toBe('')
  expect(section.getByRole('cell', { name: 'South branch' })).toBeTruthy()
})

it('reveals a saved category on its sorted page once and keeps later navigation working', () => {
  const rows = [record({ name: 'Bakery' }), record({ name: 'Dairy' })]
  const table = (reveal?: { id: string }) => (
    <Table title="Categories" rows={rows} cols={[['name', 'Name']]} size={1} reveal={reveal} />
  )
  const view = render(table())
  const section = within(view.container)
  fireEvent.click(section.getByRole('button', { name: 'Name' }))
  fireEvent.change(section.getByLabelText('Search Categories'), { target: { value: 'Bakery' } })
  const saved = { id: rows[1].id }
  view.rerender(table(saved))
  expect(section.getByRole('cell', { name: 'Dairy' })).toBeTruthy()
  fireEvent.click(section.getByLabelText('Previous page'))
  view.rerender(table(saved))
  expect(section.getByRole('cell', { name: 'Bakery' })).toBeTruthy()
})
