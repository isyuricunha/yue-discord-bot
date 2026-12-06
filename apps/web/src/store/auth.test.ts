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
  useAuthStore.setState({ token: null, user: null, isRefreshing: false, isLoading: false, sessionUnavailable: null })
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

const authError = (status?: number) => ({ isAxiosError: true, response: status === undefined ? undefined : { status } })

test.each([503, undefined])('a transient profile failure hides account data without signing out (%s)', async status => {
  vi.spyOn(axios, 'get').mockRejectedValueOnce(authError(status)).mockResolvedValueOnce({ data: member })
  const logout = vi.spyOn(axios, 'post')
  useAuthStore.setState({ user: member, token: 'fixture' })
  queryClient.setQueryData(['guilds'], [member.userId])
  await useAuthStore.getState().loadUser()
  expect(useAuthStore.getState()).toMatchObject({ user: null, token: 'fixture', sessionUnavailable: 'load' })
  expect(queryClient.getQueryData(['guilds'])).toBeUndefined()
  expect(logout).not.toHaveBeenCalled()
  await useAuthStore.getState().retrySession()
  expect(useAuthStore.getState()).toMatchObject({ user: member, sessionUnavailable: null })
})

test.each([401, 403])('a rejected session is cleared and does not offer outage recovery (%s)', async status => {
  vi.spyOn(axios, 'get').mockRejectedValueOnce(authError(status))
  useAuthStore.setState({ user: member, token: 'fixture' })
  await useAuthStore.getState().loadUser()
  expect(useAuthStore.getState()).toMatchObject({ user: null, token: null, sessionUnavailable: null })
})

test('retrying a temporarily unavailable token refresh renews and rechecks the profile', async () => {
  const post = vi.spyOn(axios, 'post').mockRejectedValueOnce(authError(503)).mockResolvedValueOnce({ data: { token: 'new-fixture' } })
  vi.spyOn(axios, 'get').mockResolvedValueOnce({ data: member })
  useAuthStore.setState({ user: member, token: 'old-fixture' })
  await expect(useAuthStore.getState().refreshToken()).resolves.toBe(false)
  expect(useAuthStore.getState()).toMatchObject({ user: null, token: 'old-fixture', sessionUnavailable: 'refresh' })
  await useAuthStore.getState().retrySession()
  expect(useAuthStore.getState()).toMatchObject({ user: member, token: 'new-fixture', sessionUnavailable: null })
  expect(post.mock.calls.map(c => c[0].endsWith('/api/auth/refresh'))).toEqual([true, true])
})
