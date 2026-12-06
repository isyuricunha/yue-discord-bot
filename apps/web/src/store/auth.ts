import { create } from 'zustand'
import axios from 'axios'
import { getApiUrl } from '../env'
import { queryClient } from '../lib/query-client'

const API_URL = getApiUrl()
const STORAGE_KEY = 'yuebot-token'

const is_dev = import.meta.env.DEV
const allow_token_storage = import.meta.env.DEV

axios.defaults.withCredentials = true

function error_details(error: unknown) {
  if (axios.isAxiosError(error)) {
    return {
      message: error.message,
      status: error.response?.status,
      code: error.code,
    }
  }

  if (error instanceof Error) {
    return { message: error.message }
  }

  return { message: 'Unknown error' }
}

interface User {
  userId: string
  username: string
  discriminator: string
  avatar: string | null
  guilds: string[]
  isOwner: boolean
}

interface AuthStore {
  token: string | null
  user: User | null
  isLoading: boolean
  isRefreshing: boolean
  sessionUnavailable: 'load' | 'refresh' | null
  retrySession: () => Promise<void>
  setToken: (token: string | null) => void
  loadUser: () => Promise<void>
  refreshToken: () => Promise<boolean>
  logout: () => void
  initialize: () => void
}

function isRejectedSession(error: unknown): boolean {
  return axios.isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403)
}

// The revision invalidates outstanding requests after a sign-out or service failure.
let sessionRevision = 0
let pendingRefresh: { revision: number; promise: Promise<boolean> } | undefined

function storeToken(token: string | null) {
  if (token) {
    if (allow_token_storage) localStorage.setItem(STORAGE_KEY, token)
    axios.defaults.headers.common.Authorization = `Bearer ${token}`
  } else {
    if (allow_token_storage) localStorage.removeItem(STORAGE_KEY)
    delete axios.defaults.headers.common.Authorization
  }
}

function is_auth_request_url(url: unknown) {
  if (typeof url !== 'string') return false
  return url.includes('/api/auth/')
}

axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    const store = useAuthStore.getState()
    const token = store.token

    const should_attempt_refresh =
      error.response?.status === 401 &&
      !originalRequest?._retry &&
      typeof token === 'string' &&
      token.length > 0 &&
      !is_auth_request_url(originalRequest?.url)

    if (should_attempt_refresh) {
      if (originalRequest.headers?.Authorization !== `Bearer ${token}`) throw error
      originalRequest._retry = true
      const revision = sessionRevision
      const flight = pendingRefresh?.revision === revision ? pendingRefresh :
        (pendingRefresh = { revision, promise: store.refreshToken() })
      try {
        if (!await flight.promise || sessionRevision !== revision) throw error
        const newToken = useAuthStore.getState().token
        if (!newToken) throw error
        originalRequest.headers.Authorization = `Bearer ${newToken}`
        return axios(originalRequest)
      } finally {
        if (pendingRefresh === flight) pendingRefresh = undefined
      }
    }

    return Promise.reject(error)
  }
)

export const useAuthStore = create<AuthStore>((set, get) => ({
  token: null,
  user: null,
  isLoading: true,
  isRefreshing: false,
  sessionUnavailable: null,
  retrySession: async () => {
    if (get().isLoading || get().isRefreshing) return
    if (get().sessionUnavailable === 'refresh') {
      await get().refreshToken()
    } else {
      await get().loadUser()
    }
  },

  initialize: () => {
    if (allow_token_storage) {
      const savedToken = localStorage.getItem(STORAGE_KEY)
      if (savedToken) {
        if (is_dev) console.log('[AuthStore] Token encontrado no localStorage')
        set({ token: savedToken })
        axios.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`
      }
    }

    // Sempre tentar carregar usuário (cookie-based session pode existir)
    get().loadUser()
  },

  setToken: (token) => {
    sessionRevision++
    queryClient.clear()
    set({ token, user: null, sessionUnavailable: null, isLoading: Boolean(token), isRefreshing: false })
    
    storeToken(token)
    if (token) void get().loadUser()
  },

  loadUser: async () => {
    const revision = sessionRevision
    set({ isLoading: true })
    try {
      const response = await axios.get(`${API_URL}/api/auth/me`)
      if (revision !== sessionRevision) return
      if (get().user && get().user?.userId !== response.data.userId) queryClient.clear()
      set({ user: response.data, isLoading: false, sessionUnavailable: null })
    } catch (error) {
      if (revision !== sessionRevision) return
      sessionRevision++
      queryClient.clear()
      if (is_dev) console.error('[AuthStore] Erro ao carregar usuário:', error_details(error))
      const rejected = isRejectedSession(error)
      if (rejected) storeToken(null)
      set({ token: rejected ? null : get().token, user: null, isLoading: false,
        isRefreshing: false, sessionUnavailable: rejected ? null : 'load' })
    }
  },

  refreshToken: async () => {
    const revision = sessionRevision
    const { token } = get()
    set({ isRefreshing: true })
    try {
      const response = await axios.post(
        `${API_URL}/api/auth/refresh`,
        {},
        token
          ? { headers: { Authorization: `Bearer ${token}` } }
          : undefined
      )
      
      if (revision !== sessionRevision) return false
      const newToken = response.data.token

      // Se o backend estiver em cookie-mode, ainda pode retornar token por compatibilidade.
      // Só persistimos localmente se ele veio de uma sessão token-based.
      if (token && newToken) {
        storeToken(newToken)
        set({ token: newToken })
      }
      await get().loadUser()
      if (revision !== sessionRevision || !get().user) return false

      set({ isRefreshing: false })
      return true
    } catch (error) {
      if (revision !== sessionRevision) return false
      if (is_dev) console.error('[AuthStore] Erro ao renovar token:', error_details(error))
      sessionRevision++
      queryClient.clear()
      const rejected = isRejectedSession(error)
      if (rejected) storeToken(null)
      set({ token: rejected ? null : get().token, user: null, isLoading: false,
        isRefreshing: false, sessionUnavailable: rejected ? null : 'refresh' })
      return false
    }
  },

  logout: () => {
    void axios.post(`${API_URL}/api/auth/logout`).catch(() => undefined)
    sessionRevision++
    queryClient.clear()
    set({ token: null, user: null, isLoading: false, isRefreshing: false, sessionUnavailable: null })
    storeToken(null)
  },
}))
