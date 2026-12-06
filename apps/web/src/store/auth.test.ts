import axios from 'axios'
import { afterEach, expect, test, vi } from 'vitest'
import { queryClient } from '../lib/query-client'
import { useAuthStore } from './auth'

function deferred<T>() {
  let resolve!: (data: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const member = { userId: 'fixture-member', username: 'Fixture', guilds: [], isOwner: false, discriminator: '0', avatar: null }
afterEach(() => {
  vi.restoreAllMocks()
  delete axios.defaults.headers.common.Authorization
  localStorage.removeItem('yuebot-token')
  queryClient.clear()
  useAuthStore.setState({ token: null, user: null, isRefreshing: false, isLoading: false })
})
test('sign-out clears cached account data and discards a pending profile request', async () => {
  const pending = deferred<{ data: typeof member }>()
  vi.spyOn(axios, 'get').mockReturnValue(pending.promise)
  vi.spyOn(axios, 'post').mockResolvedValue({ data: {} })
  useAuthStore.setState({ user: member })
  queryClient.setQueryData(['guilds'], [member.userId])
  const loading = useAuthStore.getState().loadUser()
  useAuthStore.getState().logout()
  pending.resolve({ data: member })
  await loading
  expect(useAuthStore.getState().user).toBeNull()
  expect(useAuthStore.getState().isLoading).toBe(false)
  expect(queryClient.getQueryData(['guilds'])).toBeUndefined()
})

test('a refresh that finishes after logout does not reload the previous session', async () => {
  const pending = deferred<{ data: object }>()
  vi.spyOn(axios, 'post').mockImplementation(url => url.endsWith('/refresh') ? pending.promise : Promise.resolve({ data: {} }))
  const load = vi.spyOn(axios, 'get').mockResolvedValue({ data: member })
  const refreshing = useAuthStore.getState().refreshToken()
  useAuthStore.getState().logout()
  pending.resolve({ data: {} })
  await expect(refreshing).resolves.toBe(false)
  expect(load).not.toHaveBeenCalled()
  expect(useAuthStore.getState().user).toBeNull()
})

test('refreshing a token for the same verified account preserves its existing cache', async () => {
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'rotated-fixture' } })
  vi.spyOn(axios, 'get').mockResolvedValue({ data: member })
  useAuthStore.setState({ token: 'old-fixture', user: member })
  queryClient.setQueryData(['guilds'], [member.userId])
  await expect(useAuthStore.getState().refreshToken()).resolves.toBe(true)
  expect(useAuthStore.getState().token).toBe('rotated-fixture')
  expect(queryClient.getQueryData(['guilds'])).toEqual([member.userId])
})
