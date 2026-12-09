import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, Link } from 'react-router-dom'
import { test, expect, vi } from 'vitest'
import axios from 'axios'
import SupportPage from './Support'
import { defaultSupportGoal } from '@yuebot/shared'

vi.mock('axios')
vi.mock('../env', () => ({ getApiUrl: () => 'http://localhost:3000' }))

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/guild/a/support']}>
    <Link to="/guild/b/support">Trocar servidor</Link>
    <Routes><Route path="/guild/:guildId/support" element={<SupportPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>)
}

test('initial API error exposes recovery instead of indefinite skeleton', async () => {
  vi.mocked(axios.get).mockRejectedValue(new Error('offline'))
  mount()
  expect(await screen.findByText('Erro ao carregar Apoios')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
})

test('switching guilds discards previous guild settings and unsaved drafts', async () => {
  vi.mocked(axios.get).mockImplementation(async (url) => {
    const id = url.includes('/guilds/a/') ? 'a' : 'b'
    if (url.endsWith('/support')) return { data: { config: { enabled: false, title: 'Servidor ' + id, description: '', reminderEnabled: true, reminderDaysBefore: 3 }, plans: [], roleWarnings: [], connection: null } }
    if (url.endsWith('/support/goal')) return { data: { goal: defaultSupportGoal, count: 0 } }
    return { data: { channels: [], roles: [], payments: [], entitlements: [] } }
  })
  mount()
  const first = await screen.findByDisplayValue('Servidor a')
  fireEvent.change(first, { target: { value: 'Rascunho a' } })
  fireEvent.click(screen.getByRole('link', { name: 'Trocar servidor' }))
  expect(await screen.findByDisplayValue('Servidor b')).toBeInTheDocument()
  expect(screen.queryByDisplayValue('Rascunho a')).not.toBeInTheDocument()
})

test('loads the next support payment page without losing existing records', async () => {
  const payment = (id: string) => ({ id, publicId: id, planNameSnapshot: 'Pagamento ' + id, status: 'FULFILLED', roleSyncStatus: 'SYNCED', amountCentsSnapshot: 100, userId: '123456789', createdAt: '2026-12-02T00:00:00Z' })
  vi.mocked(axios.get).mockImplementation(async (url, config) => {
    if (url.endsWith('/support')) return { data: { config: { enabled: false, title: 'Apoios', description: '', reminderEnabled: true, reminderDaysBefore: 3 }, plans: [], roleWarnings: [], connection: null } }
    if (url.endsWith('/support/goal')) return { data: { goal: defaultSupportGoal, count: 0 } }
    if (url.endsWith('/payments')) return { data: (config?.params as { cursor?: string } | undefined)?.cursor === 'first' ? { payments: [payment('second')], nextCursor: null } : { payments: [payment('first')], nextCursor: 'first' } }
    return { data: { channels: [], roles: [], entitlements: [], nextCursor: null } }
  })
  mount()
  fireEvent.click(await screen.findByRole('tab', { name: 'Histórico financeiro' }))
  expect(await screen.findByText('Pagamento first')).toBeVisible()
  fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais pagamentos' }))
  expect(await screen.findByText('Pagamento second')).toBeInTheDocument()
  expect(screen.getByText('Pagamento first')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Carregar mais pagamentos' })).not.toBeInTheDocument()
})
