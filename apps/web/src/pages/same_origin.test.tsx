import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook, screen, waitFor } from '@testing-library/react'
import axios from 'axios'
import type { PropsWithChildren } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { useGuilds } from '../hooks/useGuilds'
import { useGuildSummary } from './guild/hooks/useGuildSummary'
import { useGuildStats } from './guild/hooks/useGuildStats'
import LoginPage from './Login'

afterEach(() => {
  delete window.__ENV__
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('the same-origin login page enables Discord sign-in and loads public stats', async () => {
  window.__ENV__ = { apiUrl: '', discordClientId: '12345' }
  const request = vi.fn().mockResolvedValue(Response.json({ servers: 3, users: 7 }))
  vi.stubGlobal('fetch', request)
  render(<MemoryRouter><LoginPage /></MemoryRouter>)
  expect(screen.getByRole('button', { name: /entrar com discord/i })).toBeEnabled()
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/bot/stats', expect.anything()))
  await screen.findByText('7')
  const invite = screen.getByRole('link', { name: /convidar bot para o seu servidor discord/i })
  const href = new URL(invite.getAttribute('href')!)
  expect(href.origin).toBe('https://discord.com')
  expect(href.searchParams.get('client_id')).toBe('12345')
  expect(href.searchParams.get('permissions')).toBe('0')
  expect(href.searchParams.get('scope')).toBe('bot applications.commands')
  expect(invite).toHaveAttribute('rel', 'noopener noreferrer')
})

test('the same-origin dashboard loads the guild list, selected guild summary and stats', async () => {
  window.__ENV__ = { apiUrl: '' }
  const guild = { id: '123', name: 'Example', icon: null }
  const get = vi.spyOn(axios, 'get').mockImplementation(async (url) => ({
    data: url === '/api/guilds' ? { guilds: [guild] } : url.endsWith('/summary') ? { guild } : { totalMembers: 3 },
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => ({
    list: useGuilds(), summary: useGuildSummary(guild.id), stats: useGuildStats(guild.id),
  }), { wrapper })
  await waitFor(() => {
    expect(result.current.list.guilds).toEqual([guild])
    expect(result.current.summary.guild).toEqual(guild)
    expect(result.current.stats.data?.totalMembers).toBe(3)
  })
  expect(get.mock.calls.map(([url]) => url).sort()).toEqual(['/api/guilds', '/api/guilds/123/stats', '/api/guilds/123/summary'])
})
