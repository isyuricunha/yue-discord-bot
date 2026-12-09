import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import axios, { type AxiosResponse } from 'axios'
import type { ReactNode } from 'react'
import { expect, test, vi } from 'vitest'
import { useGuildSettingsSave } from './use_guild_settings_save'

test('an old save cannot overwrite the cache after an account change', async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const key = ['honeypot-config', '10002']
  const clearDraft = vi.fn()
  let resolveSave!: (response: AxiosResponse) => void
  const pendingSave = new Promise<AxiosResponse>((resolve) => { resolveSave = resolve })
  const save = vi.spyOn(axios, 'put').mockReturnValueOnce(pendingSave)
  const wrapper = ({ children }: { children: ReactNode }) =>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  client.setQueryData(key, { config: { channelId: 'previous' } })
  const { result, unmount } = renderHook(
    () => useGuildSettingsSave(key, '/fixture/honeypot-config', clearDraft), { wrapper },
  )
  try {
    let promise!: Promise<unknown>
    act(() => { promise = result.current.mutateAsync({ channelId: 'submitted' }) })
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    client.clear()
    client.setQueryData(key, { config: { channelId: 'other-account' } })
    await act(async () => {
      resolveSave({ data: { config: { channelId: 'submitted' } } } as AxiosResponse)
      await promise
    })
    expect(client.getQueryData(key)).toEqual({ config: { channelId: 'other-account' } })
    expect(clearDraft).not.toHaveBeenCalled()
  } finally {
    unmount()
    client.clear()
    save.mockRestore()
  }
})
