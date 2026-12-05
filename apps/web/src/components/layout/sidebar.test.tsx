import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { test, expect, vi } from 'vitest'
import { Sidebar } from './sidebar'

vi.mock('../../store/auth', () => ({ useAuthStore: () => ({ user: { isOwner: false } }) }))

test('Atlas keeps guild scope and owner filtering while searching with or without accents', async () => {
  render(<MemoryRouter initialEntries={['/guild/123/overview']}><Sidebar mobileOpen /></MemoryRouter>)
  const search = screen.getByRole('textbox', { name: 'Filtrar módulos' })
  expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  await userEvent.type(search, 'moderacao')
  expect(screen.getByRole('link', { name: 'Moderação' })).toHaveAttribute('href','/guild/123/moderation')
  expect(screen.queryByRole('link', { name: 'Apoios' })).not.toBeInTheDocument()
  await userEvent.clear(search)
  await userEvent.type(search, 'extras')
  expect(screen.getByRole('link', { name: 'Open Extras in a new tab' })).toBeInTheDocument()
  await userEvent.clear(search)
  await userEvent.type(search, 'no matching module')
  expect(screen.getByText('Nenhum módulo encontrado.')).toBeInTheDocument()
})
