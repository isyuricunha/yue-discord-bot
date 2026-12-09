import { WorkspaceTabs } from '../components/ui/workspace_tabs'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { Award, RefreshCw, Save, Trash2, UserPlus, UserMinus } from 'lucide-react'

import { getApiUrl } from '../env'
import { Badge as UiBadge, Button, Card, CardContent, EmptyState, ErrorState, FormField, Input, Skeleton, UserDisplay } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

type badge_row = {
  id: string
  name: string
  description: string | null
  category: string
  icon: string | null
  hidden: boolean
}

export default function BadgesPage() {
  const queryClient = useQueryClient()

  const [editing, setEditing] = useState<badge_row | null>(null)
  const [grant_user_id, setGrantUserId] = useState('')
  const [grant_badge_id, setGrantBadgeId] = useState('')
  const [revoke_user_id, setRevokeUserId] = useState('')
  const [revoke_badge_id, setRevokeBadgeId] = useState('')

  const [holders_badge_id, setHoldersBadgeId] = useState('')

  const holders_query = useQuery({
    queryKey: ['badge_holders', holders_badge_id],
    enabled: holders_badge_id.trim().length > 0,
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/badges/${holders_badge_id}/holders?limit=200&offset=0`)
      return response.data as {
        success: boolean
        badge: badge_row
        holders: Array<{
          userId: string
          badgeId: string
          source: string
          grantedAt: string
          expiresAt: string | null
          user: { id: string; username: string | null; avatar: string | null }
        }>
        total: number
      }
    },
  })

  const {
    data: badges,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['badges'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/badges`)
      return (response.data as { success: boolean; badges: badge_row[] }).badges
    },
  })

  const revoke_from_list_mutation = useMutation({
    mutationFn: async ({ userId, badgeId }: { userId: string; badgeId: string }) => {
      await axios.post(`${API_URL}/api/badges/revoke`, { userId, badgeId })
    },
    onSuccess: async () => {
      toast_success('Badge removida!')
      await queryClient.invalidateQueries({ queryKey: ['badge_holders', holders_badge_id] })
    },
    onError: (error: unknown) => {
      const err = error as any
      toast_error(err?.response?.data?.error || err?.message || 'Erro ao remover badge')
    },
  })

  const upsert_mutation = useMutation({
    mutationFn: async (badge: badge_row) => {
      await axios.put(`${API_URL}/api/badges`, {
        id: badge.id,
        name: badge.name,
        description: badge.description,
        category: badge.category,
        icon: badge.icon,
        hidden: badge.hidden,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['badges'] })
      toast_success('Badge salva com sucesso!')
      setEditing(null)
    },
    onError: (error: unknown) => {
      const err = error as any
      toast_error(err?.response?.data?.error || err?.message || 'Erro ao salvar badge')
    },
  })

  const grant_mutation = useMutation({
    mutationFn: async () => {
      await axios.post(`${API_URL}/api/badges/grant`, {
        userId: grant_user_id,
        badgeId: grant_badge_id,
        source: 'manual',
      })
    },
    onSuccess: () => {
      toast_success('Badge concedida!')
      setGrantUserId('')
      setGrantBadgeId('')
    },
    onError: (error: unknown) => {
      const err = error as any
      toast_error(err?.response?.data?.error || err?.message || 'Erro ao conceder badge')
    },
  })

  const revoke_mutation = useMutation({
    mutationFn: async () => {
      await axios.post(`${API_URL}/api/badges/revoke`, {
        userId: revoke_user_id,
        badgeId: revoke_badge_id,
      })
    },
    onSuccess: () => {
      toast_success('Badge removida!')
      setRevokeUserId('')
      setRevokeBadgeId('')
    },
    onError: (error: unknown) => {
      const err = error as any
      toast_error(err?.response?.data?.error || err?.message || 'Erro ao remover badge')
    },
  })

  const grouped = useMemo(() => {
    const map = new Map<string, badge_row[]>()
    for (const b of badges ?? []) {
      const key = b.category || 'other'
      const list = map.get(key) ?? []
      list.push(b)
      map.set(key, list)
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [badges])

  return (
    <div className="lumen-workspace lumen-community mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl border border-border/80 bg-surface/60 text-accent">
            <Award className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="lumen-page-title text-foreground">Badges</h1>
            <div className="text-sm text-muted-foreground">Catálogo e concessão manual</div>
          </div>
        </div>

        <Button variant="outline" size="sm" onClick={() => refetch()} className="h-11 lg:h-10">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      {isError && (
        <ErrorState
          title="Falha ao carregar badges"
          description="Não foi possível buscar /api/badges"
          onAction={() => refetch()}
        />
      )}

      <WorkspaceTabs label="Badges" panels={[
        { id: "catalog", label: "Catálogo e editor", description: "Selecione uma badge existente ou crie uma nova.", content: (<>
        <Card className="stagger-item min-w-0 overflow-hidden border-accent/20 lg:col-span-2">
          <CardContent className="space-y-4 pt-6">
            <div className="text-sm font-medium">Catálogo</div>

            {isLoading && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 9 }).map((_, i) => (
                  <Card key={i} className="overflow-hidden">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-4">
                        <Skeleton className="h-14 w-14 rounded-2xl" />
                        <div className="min-w-0 flex-1">
                          <Skeleton className="h-4 w-1/2" />
                          <Skeleton className="mt-2 h-3 w-3/4" />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {!isLoading && grouped.length === 0 && (
              <EmptyState title="Nenhuma badge cadastrada" description="Crie a primeira badge para começar." />
            )}

            {!isLoading && grouped.length > 0 && (
              <div className="space-y-6">
                {grouped.map(([category, items]) => (
                  <div key={category} className="space-y-2">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">{category}</div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {items.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                        className={[
                          'flex w-full min-w-0 items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors',
                          editing?.id === b.id
                            ? 'border-accent/60 bg-accent/10'
                            : 'border-border/80 bg-surface/40 hover:bg-surface/60',
                        ].join(' ')}
                          onClick={() => setEditing(b)}
                        >
                          <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-2">
                              <UiBadge variant={b.hidden ? 'neutral' : 'accent'}>
                                {b.icon ? `${b.icon} ` : ''}{b.name}
                              </UiBadge>
                              <span className="min-w-0 truncate text-xs text-muted-foreground">{b.id}</span>
                            </div>
                            {b.description && (
                              <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{b.description}</div>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">Editar</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

          <Card className="border-accent/20">
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-semibold">Criar / Editar</div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 lg:h-10"
                    onClick={() =>
                      setEditing({
                        id: '',
                        name: '',
                        description: null,
                        category: 'community',
                        icon: null,
                        hidden: false,
                      })
                    }
                  >
                    Nova
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11 lg:h-10"
                    onClick={() => setEditing(null)}
                    disabled={!editing}
                  >
                    Limpar
                  </Button>
                </div>
              </div>

              <FormField label="ID">
                <Input value={editing?.id ?? ''} onChange={(e) => setEditing((prev) => ({
                  id: e.target.value,
                  name: prev?.name ?? '',
                  description: prev?.description ?? null,
                  category: prev?.category ?? 'community',
                  icon: prev?.icon ?? null,
                  hidden: prev?.hidden ?? false,
                }))} />
              </FormField>

              <FormField label="Nome">
                <Input value={editing?.name ?? ''} onChange={(e) => setEditing((prev) => ({
                  id: prev?.id ?? '',
                  name: e.target.value,
                  description: prev?.description ?? null,
                  category: prev?.category ?? 'community',
                  icon: prev?.icon ?? null,
                  hidden: prev?.hidden ?? false,
                }))} />
              </FormField>

              <FormField label="Categoria">
                <Input value={editing?.category ?? ''} onChange={(e) => setEditing((prev) => ({
                  id: prev?.id ?? '',
                  name: prev?.name ?? '',
                  description: prev?.description ?? null,
                  category: e.target.value,
                  icon: prev?.icon ?? null,
                  hidden: prev?.hidden ?? false,
                }))} />
              </FormField>

              <FormField label="Ícone (emoji/texto)">
                <Input value={editing?.icon ?? ''} onChange={(e) => setEditing((prev) => ({
                  id: prev?.id ?? '',
                  name: prev?.name ?? '',
                  description: prev?.description ?? null,
                  category: prev?.category ?? 'community',
                  icon: e.target.value || null,
                  hidden: prev?.hidden ?? false,
                }))} />
              </FormField>

              <FormField label="Descrição">
                <Input value={editing?.description ?? ''} onChange={(e) => setEditing((prev) => ({
                  id: prev?.id ?? '',
                  name: prev?.name ?? '',
                  description: e.target.value || null,
                  category: prev?.category ?? 'community',
                  icon: prev?.icon ?? null,
                  hidden: prev?.hidden ?? false,
                }))} />
              </FormField>

              <div className="flex items-center gap-2">
                <Button
                  onClick={() => {
                    const current = editing
                    if (!current || !current.id.trim() || !current.name.trim() || !current.category.trim()) {
                      toast_error('Preencha id, nome e categoria')
                      return
                    }
                    upsert_mutation.mutate(current)
                  }}
                  disabled={upsert_mutation.isPending}
                  className="flex-1"
                >
                  <Save className="h-4 w-4" />
                  Salvar
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setEditing(null)}
                  aria-label="Limpar edição do distintivo"
                  disabled={!editing}
                  className="h-11 lg:h-10 px-3 text-danger hover:bg-danger/10"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </>) },
        { id: "grants", label: "Concessões", description: "Conceda ou remova badges de usuários.", content: (<>
          <Card className="border-accent/20">
            <CardContent className="space-y-4 pt-6">
              <div className="text-sm font-semibold">Conceder badge</div>
              <div className="space-y-2">
                <FormField label="User ID">
                  <Input value={grant_user_id} onChange={(e) => setGrantUserId(e.target.value)} />
                </FormField>
                <FormField label="Badge ID">
                  <Input value={grant_badge_id} onChange={(e) => setGrantBadgeId(e.target.value)} />
                </FormField>
              </div>
              <Button
                onClick={() => {
                  if (!grant_user_id.trim() || !grant_badge_id.trim()) {
                    toast_error('Preencha userId e badgeId')
                    return
                  }
                  grant_mutation.mutate()
                }}
                disabled={grant_mutation.isPending}
                className="w-full"
              >
                <UserPlus className="h-4 w-4" />
                Conceder
              </Button>
            </CardContent>
          </Card>

          <Card className="border-accent/20">
            <CardContent className="space-y-4 pt-6">
              <div className="text-sm font-semibold">Remover badge</div>
              <div className="space-y-2">
                <FormField label="User ID">
                  <Input value={revoke_user_id} onChange={(e) => setRevokeUserId(e.target.value)} />
                </FormField>
                <FormField label="Badge ID">
                  <Input value={revoke_badge_id} onChange={(e) => setRevokeBadgeId(e.target.value)} />
                </FormField>
              </div>
              <Button
                variant="ghost"
                onClick={() => {
                  if (!revoke_user_id.trim() || !revoke_badge_id.trim()) {
                    toast_error('Preencha userId e badgeId')
                    return
                  }
                  revoke_mutation.mutate()
                }}
                disabled={revoke_mutation.isPending}
                className="w-full"
              >
                <UserMinus className="h-4 w-4" />
                Remover
              </Button>
            </CardContent>
          </Card>
        </>) },
        { id: "holders", label: "Portadores", description: "Consulte os usuários que possuem uma badge.", content: (<>
          <Card className="border-accent/20">
            <CardContent className="space-y-4 pt-6">
              <div className="text-sm font-semibold">Portadores (admin)</div>

              <div className="space-y-2">
                <FormField label="Badge ID">
                  <Input value={holders_badge_id} onChange={(e) => setHoldersBadgeId(e.target.value)} />
                </FormField>
              </div>

              {!holders_badge_id.trim() && (
                <div className="text-sm text-muted-foreground">Informe um Badge ID para buscar os holders.</div>
              )}

              {holders_query.isError && (
                <ErrorState
                  title="Falha ao carregar holders"
                  description="Você precisa estar em BADGE_ADMIN_USER_IDS"
                  onAction={() => void holders_query.refetch()}
                />
              )}

              {holders_query.isLoading && (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              )}

              {!holders_query.isLoading && holders_query.data && (
                <div className="space-y-2">
                  <div className="text-xs text-muted-foreground">
                    Total: {holders_query.data.total}
                  </div>
                  {holders_query.data.holders.length === 0 ? (
                    <div className="text-sm text-muted-foreground">Ninguém possui essa badge.</div>
                  ) : (
                    <div className="max-h-[320px] space-y-2 overflow-auto">
                      {holders_query.data.holders.map((h) => (
                        <div
                          key={`${h.userId}:${h.badgeId}`}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface/40 px-4 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <UserDisplay userId={h.userId} username={h.user.username} />
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="shrink-0"
                            disabled={revoke_from_list_mutation.isPending}
                            onClick={() => revoke_from_list_mutation.mutate({ userId: h.userId, badgeId: h.badgeId })}
                          >
                            Remover
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </>) }
      ]} />
    </div>
  )
}
