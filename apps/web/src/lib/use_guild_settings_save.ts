import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import axios from 'axios'
import { toast_error, toast_success } from '../store/toast'

export function useGuildSettingsSave<Saved, Patch>(queryKey: QueryKey, url: string, clearDraft: () => void) {
  const client = useQueryClient()
  const filter = { queryKey, exact: true }
  const cacheEntry = () => client.getQueryCache().find(filter)

  return useMutation({
    mutationFn: async (patch: Patch) => (await axios.put<Saved>(url, patch)).data,
    onMutate: cacheEntry,
    onSuccess: async (saved, _patch, originalQuery) => {
      // Sign-out and account changes clear the cache. A response from the
      // previous session must not recreate or overwrite the new cache entry.
      if (!originalQuery || cacheEntry() !== originalQuery) return
      await client.cancelQueries(filter)
      if (cacheEntry() !== originalQuery) return
      client.setQueryData(queryKey, saved)
      clearDraft()
      toast_success('Configurações salvas com sucesso!')
    },
    onError: (error, _patch, originalQuery) => {
      if (cacheEntry() !== originalQuery) return
      const detail = axios.isAxiosError(error) ? error.response?.data?.error : undefined
      const message = typeof detail === 'string' ? detail : error.message
      toast_error(message || 'Erro ao salvar configurações')
    },
  })
}
