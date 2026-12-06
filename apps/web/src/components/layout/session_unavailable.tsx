import { useAuthStore } from '../../store/auth'
import { ErrorState } from '../ui/error_state'

export function SessionUnavailable() {
  const retry = useAuthStore(state => state.retrySession)
  const isRetrying = useAuthStore(state => state.isLoading || state.isRefreshing)
  return (
    <main className="mx-auto grid min-h-screen max-w-lg content-center p-6">
      <ErrorState title="Não foi possível verificar sua sessão"
        description="O painel está temporariamente indisponível. Tente novamente para continuar."
        onAction={isRetrying ? undefined : () => void retry()} />
    </main>
  )
}
