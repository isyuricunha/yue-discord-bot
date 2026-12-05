import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { test, expect, vi } from 'vitest'
import { defaultSupportGoal } from '@yuebot/shared'
import axios from 'axios'
import { SupportGoal } from './SupportGoal'

vi.mock('axios')
vi.mock('../../env', () => ({ getApiUrl: () => 'http://localhost:3000' }))

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(<QueryClientProvider client={client}><SupportGoal guildId="guild" plans={[]} /></QueryClientProvider>)
}

test('cannot edit default settings before the actual saved goal arrives', async () => {
  let resolve!: (value: unknown) => void
  const pending = new Promise(value => { resolve = value })
  vi.mocked(axios.get).mockImplementation(async url => url.endsWith('/goal') ? pending : { data: { channels: [] } })
  mount()
  expect(screen.queryByRole('switch', { name: 'Meta habilitada' })).not.toBeInTheDocument()
  resolve({ data: { goal: { ...defaultSupportGoal, title: 'Meta existente', target: 200 }, count: 2 } })
  expect(await screen.findByDisplayValue('Meta existente')).toBeInTheDocument()
  expect(screen.getByDisplayValue('200')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Salvar meta' })).toBeDisabled()
})

test('initial goal failure offers recovery without an editable default draft', async () => {
  vi.mocked(axios.get).mockImplementation(async url => {
    if (url.endsWith('/goal')) throw Error('offline')
    return { data: { channels: [] } }
  })
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a meta')
  expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  vi.mocked(axios.get).mockImplementation(async url => url.endsWith('/goal') ? { data: { goal: defaultSupportGoal, count: 0 } } : { data: { channels: [] } })
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByRole('switch', { name: 'Meta habilitada' })).toBeInTheDocument()
})
