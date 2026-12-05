import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { ArrowRightLeft, Coins, RefreshCw, Shield } from 'lucide-react'

import { getApiUrl } from '../env'
import { Button, Card, CardContent, CardHeader, EmptyState, ErrorState, FormField, Input, Skeleton } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'
import { useAuthStore } from '../store/auth'
import { format_luazinhas } from '../lib/luazinhas'

const API_URL = getApiUrl()

type tx_row = {
  id: string
  type: string
  amount: string
  fromUserId: string | null
  toUserId: string | null
  guildId: string | null
  reason: string | null
  metadata: unknown
  createdAt: string
}

export default function EconomyPage() {
  const { user } = useAuthStore()

  const [transfer_to, set_transfer_to] = useState('')
  const [transfer_amount, set_transfer_amount] = useState('')
  const [transfer_reason, set_transfer_reason] = useState('')
  const [is_transfer_loading, set_is_transfer_loading] = useState(false)

  const [admin_user_id, set_admin_user_id] = useState('')
  const [admin_amount, set_admin_amount] = useState('')
  const [admin_reason, set_admin_reason] = useState('')
  const [is_admin_loading, set_is_admin_loading] = useState(false)

  const {
    data: me,
    isLoading: is_me_loading,
    isError: is_me_error,
    refetch: refetch_me,
  } = useQuery({
    queryKey: ['economy', 'me'],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/economy/me`)
      return res.data as { success: boolean; balance: string }
    },
  })

  const {
    data: tx_data,
    isLoading: is_tx_loading,
    isError: is_tx_error,
    refetch: refetch_txs,
  } = useQuery({
    queryKey: ['economy', 'transactions'],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/economy/transactions`, { params: { limit: 50, offset: 0 } })
      return res.data as { success: boolean; transactions: tx_row[]; total: number }
    },
  })

  const balance_label = useMemo(() => {
    return format_luazinhas(me?.balance ?? '0')
  }, [me?.balance])

  const do_transfer = async () => {
    set_is_transfer_loading(true)
    try {
      const payload = {
        toUserId: transfer_to.trim(),
        amount: transfer_amount.trim(),
        reason: transfer_reason.trim() || undefined,
      }

      await axios.post(`${API_URL}/api/economy/transfer`, payload)
      toast_success('Transferência realizada!')
      set_transfer_amount('')
      set_transfer_reason('')
      await Promise.all([refetch_me(), refetch_txs()])
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Erro ao transferir'
      toast_error(msg)
    } finally {
      set_is_transfer_loading(false)
    }
  }

  const do_admin_adjust = async (mode: 'add' | 'remove') => {
    set_is_admin_loading(true)
    try {
      const payload = {
        userId: admin_user_id.trim(),
        amount: admin_amount.trim(),
        reason: admin_reason.trim() || undefined,
      }

      await axios.post(`${API_URL}/api/economy/admin/${mode}`, payload)
      toast_success(mode === 'add' ? 'Saldo adicionado!' : 'Saldo removido!')
      set_admin_amount('')
      set_admin_reason('')
      await Promise.all([refetch_me(), refetch_txs()])
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Erro ao ajustar saldo'
      toast_error(msg)
    } finally {
      set_is_admin_loading(false)
    }
  }

  return (
    <div className="lumen-workspace lumen-ledger mx-auto w-full max-w-5xl space-y-6">
      <div className="flex items-start flex-wrap justify-between gap-4">
        <div>
          <h1 className="lumen-page-title text-foreground">Economia</h1>
          <div className="mt-1 text-sm text-muted-foreground">Saldo e transações (luazinhas)</div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            className="h-11 lg:h-10"
            onClick={() => {
              void refetch_me()
              void refetch_txs()
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </Button>

          <Card className="lunar-wallet border-accent/20 min-w-0 max-w-full">
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-border/80 bg-surface/60 text-accent">
                  <Coins className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-xs text-muted-foreground">Seu saldo</div>
                  <div className="text-lg font-semibold break-words">
                    {is_me_loading ? <Skeleton className="h-5 w-24" /> : `${balance_label} luazinhas`}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {(is_me_error || is_tx_error) && (
        <ErrorState
          title="Não foi possível carregar a economia"
          description="Falha ao buscar saldo e/ou histórico."
          onAction={() => {
            void refetch_me()
            void refetch_txs()
          }}
        />
      )}

      <div className="lunar-studio-split">
        <Card className="stagger-item">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-accent" />
              <h2 id="lumen-economy-transfer" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Transferir</h2>
            </div>
            <div className="text-xs text-muted-foreground">Envia luazinhas para outro usuário (por ID)</div>
          </CardHeader>
          <CardContent className="space-y-3">
            <FormField label="ID do usuário no Discord">
              <Input placeholder="ID do usuário no Discord" value={transfer_to} onChange={(e) => set_transfer_to(e.target.value)} />
            </FormField>
            <FormField label="Quantia">
              <Input placeholder="Quantia" value={transfer_amount} onChange={(e) => set_transfer_amount(e.target.value)} />
            </FormField>
            <FormField label="Motivo (opcional)">
              <Input placeholder="Motivo (opcional)" value={transfer_reason} onChange={(e) => set_transfer_reason(e.target.value)} />
            </FormField>
            <Button className="w-full" isLoading={is_transfer_loading} onClick={() => void do_transfer()} disabled={!transfer_to.trim() || !transfer_amount.trim()}>
              Transferir
            </Button>
          </CardContent>
        </Card>

        <Card className="stagger-item">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent" />
              <div className="text-sm font-semibold">Admin</div>
            </div>
            <div className="text-xs text-muted-foreground">
              Ajustes globais (apenas allowlist). Você: {user?.isOwner ? 'owner' : 'normal'}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <FormField label="Usuário (ID)">
              <Input placeholder="Usuário (ID)" value={admin_user_id} onChange={(e) => set_admin_user_id(e.target.value)} />
            </FormField>
            <FormField label="Quantia">
              <Input placeholder="Quantia" value={admin_amount} onChange={(e) => set_admin_amount(e.target.value)} />
            </FormField>
            <FormField label="Motivo (opcional)">
              <Input placeholder="Motivo (opcional)" value={admin_reason} onChange={(e) => set_admin_reason(e.target.value)} />
            </FormField>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                isLoading={is_admin_loading}
                disabled={!admin_user_id.trim() || !admin_amount.trim()}
                onClick={() => void do_admin_adjust('add')}
              >
                Adicionar
              </Button>
              <Button
                variant="outline"
                isLoading={is_admin_loading}
                disabled={!admin_user_id.trim() || !admin_amount.trim()}
                onClick={() => void do_admin_adjust('remove')}
                className="border-danger/60 text-danger hover:border-danger hover:bg-danger/10"
              >
                Remover
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="space-y-1">
          <h2 id="lumen-economy-transactions" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Transações recentes</h2>
          <div className="text-xs text-muted-foreground">Últimas 50 movimentações</div>
        </CardHeader>
        <CardContent className="space-y-2">
          {is_tx_loading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : tx_data?.transactions?.length ? (
            <div className="space-y-2">
              {tx_data.transactions.map((tx) => (
                <div key={tx.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border/70 bg-surface/40 px-3 py-2">
                  <div className="flex items-center gap-3 min-w-0 flex-1 basis-[200px]">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
                       <ArrowRightLeft className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold uppercase">{tx.type}</div>
                      <div className="text-xs text-muted-foreground break-words">
                        {tx.fromUserId ? `De: @...${tx.fromUserId.slice(-5)}` : ''}
                        {tx.fromUserId && tx.toUserId ? ' → ' : ''}
                        {tx.toUserId ? `Para: @...${tx.toUserId.slice(-5)}` : ''}
                        {tx.reason ? ` • ${tx.reason}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className={[
                    'shrink-0 text-sm font-bold',
                    tx.type === 'remove' ? 'text-danger' : 'text-success',
                  ].join(' ')}>
                    {tx.type === 'remove' ? '-' : '+'}{format_luazinhas(tx.amount)} 🌙
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Nenhuma transação" description="Ainda não há movimentações para exibir." />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
