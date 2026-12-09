import { WorkspaceTabs } from '../components/ui/workspace_tabs'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { Save, Star } from 'lucide-react'

import { getApiUrl } from '../env'
import { Button, Card, CardContent, EmptyState, ErrorState, Input, Select, Skeleton, Switch, PageHeader, ModuleLayout } from '../components/ui'
import { channel_label } from '../lib/discord'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

type api_channel = {
  id: string
  name: string
  type: number
}

type starboard_config = {
  enabled: boolean
  channelId: string | null
  emoji: string
  threshold: number
  ignoreBots: boolean
}

type api_starboard_post = {
  id: string
  sourceChannelId: string
  sourceMessageId: string
  starboardChannelId: string
  starboardMessageId: string
  authorId: string
  starCount: number
  createdAt: string
  updatedAt: string
}

const CHANNEL_TYPE_GUILD_TEXT = 0
const CHANNEL_TYPE_GUILD_ANNOUNCEMENT = 5

export default function StarboardPage() {
  const { guildId } = useParams()
  const queryClient = useQueryClient()
  const has_initialized = useRef(false)

  const [config, set_config] = useState<starboard_config | null>(null)

  const {
    data: channels_data,
    isLoading: is_channels_loading,
    isError: is_channels_error,
    refetch: refetch_channels,
  } = useQuery({
    queryKey: ['channels', guildId],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/channels`)
      return res.data as { success: boolean; channels: api_channel[] }
    },
  })

  const {
    data: config_data,
    isLoading: is_config_loading,
    isError: is_config_error,
    refetch: refetch_config,
  } = useQuery({
    queryKey: ['starboard-config', guildId],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/starboard-config`)
      return res.data as { success: boolean; config: starboard_config }
    },
  })

  useEffect(() => {
    if (!config_data?.config) return
    if (has_initialized.current) return
    has_initialized.current = true

    set_config({
      enabled: Boolean(config_data.config.enabled),
      channelId: config_data.config.channelId ?? null,
      emoji: config_data.config.emoji ?? '⭐',
      threshold: typeof config_data.config.threshold === 'number' ? config_data.config.threshold : 3,
      ignoreBots: Boolean(config_data.config.ignoreBots),
    })
  }, [config_data])

  const channels = useMemo(() => {
    const list = channels_data?.channels ?? []
    return list.slice().sort((a, b) => a.name.localeCompare(b.name))
  }, [channels_data])

  const text_channels = useMemo(
    () => channels.filter((c) => c.type === CHANNEL_TYPE_GUILD_TEXT || c.type === CHANNEL_TYPE_GUILD_ANNOUNCEMENT),
    [channels]
  )

  const save_mutation = useMutation({
    mutationFn: async (payload: starboard_config) => {
      await axios.put(`${API_URL}/api/guilds/${guildId}/starboard-config`, {
        enabled: payload.enabled,
        channelId: payload.channelId,
        emoji: payload.emoji,
        threshold: payload.threshold,
        ignoreBots: payload.ignoreBots,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['starboard-config', guildId] })
      toast_success('Configurações salvas!')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao salvar configurações')
    },
  })

  const posts_query = useInfiniteQuery({
    queryKey: ['starboard-posts', guildId],
    queryFn: async ({ pageParam }) => {
      const params: Record<string, string | number> = { limit: 25 }
      if (typeof pageParam === 'string' && pageParam) params.cursor = pageParam

      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/starboard/posts`, { params })
      return res.data as { success: boolean; posts: api_starboard_post[]; nextCursor: string | null }
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  })

  const all_posts = useMemo(() => {
    const pages = posts_query.data?.pages ?? []
    return pages.flatMap((p) => p.posts ?? [])
  }, [posts_query.data])

  const is_loading = is_channels_loading || is_config_loading
  const is_error = is_channels_error || is_config_error

  const handle_save = () => {
    if (!config) return
    const threshold = Math.max(1, Math.min(50, Math.floor(config.threshold)))
    const emoji = (config.emoji || '⭐').trim()

    save_mutation.mutate({
      ...config,
      threshold,
      emoji,
    })
  }

  const is_save_disabled =
    !config ||
    is_loading ||
    (config.enabled && (!config.channelId || config.channelId.trim().length === 0)) ||
    (config.emoji ?? '').trim().length === 0

  return (
    <ModuleLayout className="lumen-workspace lumen-community">
      <PageHeader
        icon={Star}
        title="Starboard"
        description="Reposte mensagens populares com estrelas"
      >
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-11 lg:h-10"
            onClick={() => {
              refetch_channels()
              refetch_config()
              posts_query.refetch()
            }}
          >
            Atualizar
          </Button>
          <Button onClick={handle_save} isLoading={save_mutation.isPending} disabled={is_save_disabled} className="shrink-0">
            <Save className="h-4 w-4" />
            <span>Salvar</span>
          </Button>
        </div>
      </PageHeader>

      {is_error && (
        <ErrorState
          title="Erro ao carregar starboard"
          description="Não foi possível carregar canais/configuração do starboard."
          actionLabel="Tentar novamente"
          onAction={() => {
            refetch_channels()
            refetch_config()
          }}
        />
      )}

      <WorkspaceTabs label="Starboard" panels={[
        { id: "config", label: "Configuração", description: "Escolha o canal e os critérios para destacar mensagens.", content: (<>
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="lumen-starboard-enable" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Ativar starboard</h2>
              <div className="text-xs text-muted-foreground">Quando uma mensagem atingir o limite de reações, ela é repostada.</div>
            </div>

            <Switch checked={Boolean(config?.enabled)} onCheckedChange={(checked) => config && set_config({ ...config, enabled: checked })} disabled={is_loading} label="Starboard habilitado" />
          </div>

          {is_loading || !config ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <div className="text-sm font-medium">Canal do starboard</div>
                <div className="mt-1 text-xs text-muted-foreground">Onde serão repostadas as mensagens.</div>
                <div className="mt-2">
                  <Select value={config.channelId ?? ''} onValueChange={(v) => set_config({ ...config, channelId: v || null })}>
                    <option value="">Selecione um canal</option>
                    {text_channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {channel_label(ch)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <div className="text-sm font-medium">Emoji</div>
                <div className="mt-1 text-xs text-muted-foreground">Ex: ⭐, 🌟 ou &lt;:star:123&gt;.</div>
                <div className="mt-2">
                  <Input value={config.emoji} onChange={(e) => set_config({ ...config, emoji: e.target.value })} placeholder="⭐" aria-label="Emoji do starboard" />
                </div>
              </div>

              <div>
                <div className="text-sm font-medium">Limite</div>
                <div className="mt-1 text-xs text-muted-foreground">Quantidade mínima de reações para entrar no starboard.</div>
                <div className="mt-2">
                  <Input
                    value={String(config.threshold)}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value || '0', 10)
                      set_config({ ...config, threshold: Number.isNaN(parsed) ? 1 : parsed })
                    }}
                    placeholder="3"
                    aria-label="Limite de reações do starboard"
                  />
                </div>
              </div>

              <div className="flex items-start flex-wrap justify-between gap-4 rounded-2xl border border-border/70 bg-surface/30 p-4">
                <div>
                  <div className="text-sm font-medium">Ignorar bots</div>
                  <div className="mt-1 text-xs text-muted-foreground">Não inclui mensagens enviadas por bots.</div>
                </div>

                <Switch checked={config.ignoreBots} onCheckedChange={(checked) => set_config({ ...config, ignoreBots: checked })} label="Ignorar bots" />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
        </>) },
        { id: "posts", label: "Publicações", description: "Consulte as mensagens destacadas.", content: (<>
      <Card>
        <CardContent className="space-y-4 p-6">
          <div>
            <h2 id="lumen-starboard-posts" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Posts</h2>
            <div className="mt-1 text-xs text-muted-foreground">Mensagens que já foram para o starboard.</div>
          </div>

          {posts_query.isLoading ? (
            <Skeleton className="h-28 w-full" />
          ) : posts_query.isError ? (
            <ErrorState
              title="Erro ao carregar posts"
              description="Não foi possível buscar os posts do starboard."
              actionLabel="Tentar novamente"
              onAction={() => posts_query.refetch()}
            />
          ) : all_posts.length === 0 ? (
            <EmptyState title="Nenhum post ainda" description="Mensagens que entrarem no starboard aparecerão aqui." />
          ) : (
            <div className="space-y-2">
              {all_posts.map((p) => (
                <div key={p.id} className="rounded-2xl border border-border/70 bg-surface/30 px-4 py-3">
                  <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-medium">
                        <Star className="h-4 w-4 text-accent fill-accent" />
                        <span className="text-sm font-semibold">{p.starCount}</span>
                        <span className="text-muted-foreground text-sm">estrelas</span>
                        <span className="mx-2 text-border/50">•</span>
                        <span className="font-mono text-xs max-w-[120px] truncate">{p.sourceMessageId}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>Autor: <span className="font-mono text-foreground/80">{p.authorId}</span></span>
                        <span>•</span>
                        <span>Canal: <span className="font-mono text-foreground/80">{p.sourceChannelId}</span></span>
                      </div>
                      <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <span>Mensagem no starboard:</span>
                        <span className="font-mono text-foreground/70">{p.starboardMessageId}</span>
                      </div>
                    </div>
                    </div>
                    <div className="text-xs text-muted-foreground">{new Date(p.createdAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}

              {posts_query.hasNextPage && (
                <div className="pt-2">
                  <Button type="button" variant="outline" onClick={() => posts_query.fetchNextPage()} isLoading={posts_query.isFetchingNextPage}>
                    <span>Carregar mais</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
        </>) }
      ]} />
    </ModuleLayout>
  )
}