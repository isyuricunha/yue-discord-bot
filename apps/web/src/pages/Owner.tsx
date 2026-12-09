import { WorkspaceTabs } from '../components/ui/workspace_tabs'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { Ban, Crown, ExternalLink, LogOut, RefreshCw, Search, Send, Settings, Shield, Sparkles, Users } from 'lucide-react'

import { getApiUrl } from '../env'
import { Badge, Button, Card, CardContent, FormField, Input, Select, Skeleton, Switch, Textarea } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

type guild = {
  id: string
  name: string
  icon: string | null
  ownerId?: string
  addedAt?: string
}

type bot_presence_settings = {
  presenceEnabled: boolean
  presenceStatus: 'online' | 'idle' | 'dnd' | 'invisible'
  activityType: 'playing' | 'streaming' | 'listening' | 'watching' | 'competing' | null
  activityName: string | null
  activityUrl: string | null
}

type bot_app_description_response = {
  success: boolean
  appDescription: string | null
}

type diagnostics_issue = {
  kind: string
  message: string
  meta?: Record<string, unknown>
}

type diagnostics_guild_result = {
  guildId: string
  guildName: string
  issues: diagnostics_issue[]
}

type owner_diagnostics_response = {
  success: boolean
  timestamp: string
  api: {
    status: 'ok'
  }
  internalBotApi: {
    status: 'ok' | 'down'
    error?: string
  }
  guilds: diagnostics_guild_result[]
}

type blocked_guilds_response = {
  success: boolean
  blockedGuildIds: string[]
}

export default function OwnerPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'name_asc' | 'name_desc' | 'added_desc' | 'added_asc'>('name_asc')
  const [added_from, setAddedFrom] = useState('')
  const [added_to, setAddedTo] = useState('')

  const [app_description, set_app_description] = useState('')
  const has_initialized_app_description = useRef(false)

  const [presence_enabled, set_presence_enabled] = useState(false)
  const [presence_status, set_presence_status] = useState<bot_presence_settings['presenceStatus']>('online')
  const [activity_type, set_activity_type] = useState<bot_presence_settings['activityType']>(null)
  const [activity_name, set_activity_name] = useState('')
  const [activity_url, set_activity_url] = useState('')

  const has_initialized_presence = useRef(false)

  const [announcement_content, set_announcement_content] = useState('')
  const [announcement_release_tag, set_announcement_release_tag] = useState<string | null>(null)
  const [announcement_image_url, set_announcement_image_url] = useState('')
  const [announcement_preview_id, set_announcement_preview_id] = useState<string | null>(null)
  const [announcement_preview, set_announcement_preview] = useState<any>(null)
  const [announcement_confirm, set_announcement_confirm] = useState('')
  const [announcement_result, set_announcement_result] = useState<any>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['owner', 'guilds'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/guilds`)
      return response.data.guilds as guild[]
    },
  })

  const { data: blocked_data } = useQuery({
    queryKey: ['owner', 'guilds', 'blocked'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/owner/guilds/blocked`)
      return response.data as blocked_guilds_response
    },
  })

  const blocked_set = useMemo(() => new Set((blocked_data?.blockedGuildIds ?? []).filter(Boolean)), [blocked_data])

  const toggleBlockedMutation = useMutation({
    mutationFn: async (input: { guildId: string; blocked: boolean }) => {
      const response = await axios.put(`${API_URL}/api/owner/guilds/${input.guildId}/blocked`, { blocked: input.blocked })
      return response.data as blocked_guilds_response
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['owner', 'guilds', 'blocked'], data)
      toast_success('Lista de bloqueio atualizada.', 'Owner')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao atualizar bloqueio', 'Owner')
    },
  })

  const leaveGuildMutation = useMutation({
    mutationFn: async (guild_id: string) => {
      const response = await axios.post(`${API_URL}/api/owner/guilds/${guild_id}/leave`)
      return response.data as { success: boolean }
    },
    onSuccess: () => {
      toast_success('Bot saiu do servidor.', 'Owner')
      queryClient.invalidateQueries({ queryKey: ['owner', 'guilds'] })
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao sair do servidor', 'Owner')
    },
  })

  const { data: diagnostics_data, isFetching: isDiagnosticsLoading, isError: diagnosticsFailed, refetch: refetchDiagnostics } = useQuery({
    queryKey: ['owner', 'diagnostics'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/owner/diagnostics`)
      return response.data as owner_diagnostics_response
    },
  })

  const saveAppDescriptionMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        appDescription: app_description.trim().length > 0 ? app_description.trim() : null,
      }
      const response = await axios.put(`${API_URL}/api/owner/bot/app-description`, payload)
      return response.data as bot_app_description_response
    },
    onSuccess: (data) => {
      toast_success('Bio do bot atualizada.', 'Bot')
      queryClient.setQueryData(['owner', 'bot', 'app-description'], data.appDescription)
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao atualizar bio do bot', 'Bot falhou')
    },
  })

  const { data: presence_data, isLoading: isPresenceLoading } = useQuery({
    queryKey: ['owner', 'bot', 'presence'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/owner/bot/presence`)
      const presence = (response.data as { success: boolean; presence: bot_presence_settings }).presence
      return presence
    },
  })

  const { data: app_description_data, isLoading: isAppDescriptionLoading } = useQuery({
    queryKey: ['owner', 'bot', 'app-description'],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/owner/bot/app-description`)
      const payload = response.data as { success: boolean; appDescription: string | null }
      return payload.appDescription
    },
  })

  useEffect(() => {
    if (!presence_data) return
    if (has_initialized_presence.current) return
    has_initialized_presence.current = true

    set_presence_enabled(Boolean(presence_data.presenceEnabled))
    set_presence_status((presence_data.presenceStatus ?? 'online') as bot_presence_settings['presenceStatus'])
    set_activity_type((presence_data.activityType ?? null) as bot_presence_settings['activityType'])
    set_activity_name(presence_data.activityName ?? '')
    set_activity_url(presence_data.activityUrl ?? '')
  }, [presence_data])

  useEffect(() => {
    if (app_description_data === undefined) return
    if (has_initialized_app_description.current) return
    has_initialized_app_description.current = true

    set_app_description(app_description_data ?? '')
  }, [app_description_data])

  const savePresenceMutation = useMutation({
    mutationFn: async () => {
      const payload: bot_presence_settings = {
        presenceEnabled: presence_enabled,
        presenceStatus: presence_status,
        activityType: activity_type,
        activityName: activity_name.trim() ? activity_name.trim() : null,
        activityUrl: activity_url.trim() ? activity_url.trim() : null,
      }

      const response = await axios.put(`${API_URL}/api/owner/bot/presence`, payload)
      return response.data as { success: boolean; presence: bot_presence_settings }
    },
    onSuccess: (data) => {
      toast_success('Rich Presence atualizado.', 'Presence')
      queryClient.setQueryData(['owner', 'bot', 'presence'], data.presence)
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao atualizar presence', 'Presence falhou')
    },
  })

  const syncMutation = useMutation({
    mutationFn: async (guild_id: string) => {
      const response = await axios.post(`${API_URL}/api/owner/guilds/${guild_id}/sync`)
      return response.data as { success: boolean; guild: guild }
    },
    onSuccess: (data) => {
      toast_success(`Guild sincronizada: ${data.guild.name}`, 'Sync')
      queryClient.invalidateQueries({ queryKey: ['owner', 'guilds'] })
    },
    onError: (error: unknown) => {
      const code = axios.isAxiosError<{ code?: string }>(error) ? error.response?.data?.code : undefined
      const message = code === 'guild_not_found'
        ? 'O Discord não encontrou o servidor. Nenhum dado foi removido.'
        : code === 'guild_inaccessible'
          ? 'O bot não tem acesso ao servidor. Nenhum dado foi removido.'
          : 'Não foi possível sincronizar agora. Nenhum dado foi removido.'
      toast_error(message, 'Sincronização falhou')
    },
  })

  const [announcement_preview_key, set_announcement_preview_key] = useState<string | null>(null)
  const announcement_payload = {
        content: announcement_content.trim(),
        imageUrl: announcement_image_url.trim() || undefined,
        query: query || undefined,
        addedFrom: added_from || undefined,
        addedTo: added_to || undefined,
        releaseTag: announcement_release_tag ?? undefined,
  }
  const announcement_preview_current = Boolean(announcement_preview_id) && announcement_preview_key === JSON.stringify(announcement_payload)
  const previewAnnouncementMutation = useMutation({
    mutationFn: async (payload: typeof announcement_payload) => {
      const response = await axios.post(`${API_URL}/api/owner/announcements/preview`, payload)
      return response.data as { success: boolean; previewId: string; preview: any }
    },
    onSuccess: (data, payload) => {
      set_announcement_preview_key(JSON.stringify(payload))
      set_announcement_preview_id(data.previewId)
      set_announcement_preview(data.preview)
      set_announcement_result(null)
      set_announcement_confirm('')
      toast_success('Preview gerado. Revise os alvos antes de enviar.', 'Preview')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao gerar preview', 'Preview falhou')
    },
  })

  const executeAnnouncementMutation = useMutation({
    mutationFn: async () => {
      if (!announcement_preview_id || !announcement_preview_current || announcement_confirm !== 'CONFIRMAR') throw new Error('Gere uma prévia atual e confirme o envio.')
      const expected_sendable = typeof announcement_preview?.sendable === 'number' ? announcement_preview.sendable : 0
      const payload = {
        previewId: announcement_preview_id,
        confirm: announcement_confirm,
        expectedSendable: expected_sendable,
      }
      const response = await axios.post(`${API_URL}/api/owner/announcements/execute`, payload)
      return response.data as { success: boolean; result: any }
    },
    onSuccess: (data) => {
      set_announcement_result(data.result)
      toast_success('Anúncio executado. Veja o relatório.', 'Anúncio')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao executar anúncio', 'Anúncio falhou')
    },
  })

  const humanizeAnnouncementMutation = useMutation({
    mutationFn: async () => {
      const response = await axios.post(`${API_URL}/api/owner/announcements/humanize`, {
        content: announcement_content.trim(),
      })
      return response.data as { success: boolean; content: string }
    },
    onSuccess: (data) => {
      set_announcement_content(data.content)
      toast_success('Anúncio reescrito na voz da Yue. Revise antes de enviar.', 'Yue')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao reescrever o anúncio', 'Yue')
    },
  })

  const releaseCheckMutation = useMutation({
    mutationFn: async () => {
      const response = await axios.get(`${API_URL}/api/owner/announcements/release-check`)
      return response.data as { latestTag: string; lastAnnouncedTag: string | null; hasNew: boolean }
    },
  })

  const generateFromReleaseMutation = useMutation({
    mutationFn: async () => {
      const response = await axios.post(`${API_URL}/api/owner/announcements/generate-from-release`)
      return response.data as { success: boolean; tag: string; draft: string }
    },
    onSuccess: (data) => {
      set_announcement_content(data.draft)
      set_announcement_release_tag(data.tag)
      toast_success(`Comunicado da ${data.tag} gerado. Revise antes de enviar.`, 'Yue')
    },
    onError: (error: any) => {
      toast_error(error.response?.data?.error || error.message || 'Erro ao gerar o comunicado', 'Yue')
    },
  })

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = data ?? []

    const parse_date_input = (value: string) => {
      const trimmed = value.trim()
      if (!trimmed) return null
      const match = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      if (!match) return null
      return new Date(`${trimmed}T00:00:00.000Z`)
    }

    const from_date = parse_date_input(added_from)
    const to_date = parse_date_input(added_to)

    const in_range = (added_at?: string) => {
      if (!from_date && !to_date) return true
      if (!added_at) return false
      const parsed = new Date(added_at)
      if (!Number.isFinite(parsed.getTime())) return false

      if (from_date && parsed < from_date) return false
      if (to_date) {
        const end = new Date(to_date)
        end.setUTCDate(end.getUTCDate() + 1)
        if (parsed >= end) return false
      }

      return true
    }

    const searched = !q
      ? base
      : base.filter((g) => {
        const id_match = g.id.toLowerCase().includes(q)
        const name_match = g.name.toLowerCase().includes(q)
        const owner_match = (g.ownerId ?? '').toLowerCase().includes(q)
        return id_match || name_match || owner_match
      })

    const range_filtered = searched.filter((g) => in_range(g.addedAt))

    const to_time = (value?: string) => {
      if (!value) return 0
      const parsed = Date.parse(value)
      return Number.isFinite(parsed) ? parsed : 0
    }

    return range_filtered.slice().sort((a, b) => {
      if (sort === 'name_asc') return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
      if (sort === 'name_desc') return b.name.localeCompare(a.name, 'pt-BR', { sensitivity: 'base' })

      const a_time = to_time(a.addedAt)
      const b_time = to_time(b.addedAt)
      if (sort === 'added_asc') return a_time - b_time
      return b_time - a_time
    })
  }, [data, query, sort, added_from, added_to])

  const format_added_at = (value?: string) => {
    if (!value) return null
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return null
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date)
  }

  return (
    <div className="lumen-workspace lumen-ledger mx-auto w-full max-w-7xl space-y-6">
      <div className="flex items-start flex-wrap justify-between gap-4">
        <div>
          <h1 className="lumen-page-title text-foreground">Admin</h1>
          <div className="mt-1 text-sm text-muted-foreground">
            Acesso global aos servidores onde o bot está instalado.
          </div>
        </div>
        <Button type="button" variant="outline" onClick={() => navigate('/owner/panel-ai')}>Ella no Painel</Button>
      </div>

      <WorkspaceTabs label="Administração" panels={[
        { id: "diagnostics", label: "Diagnósticos", description: "Acompanhe o estado dos serviços.", content: (<>
      <Card className="border-accent/20">
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="lumen-owner-diagnostics" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Diagnósticos</h2>
              <div className="mt-1 text-sm text-muted-foreground">
                Saúde do internal bot API e inconsistências comuns de configuração.
              </div>
            </div>
            <Button type="button" variant="outline" onClick={() => refetchDiagnostics()} isLoading={isDiagnosticsLoading}>
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
          </div>

          <p role="status" className="text-sm text-muted-foreground">
            {diagnosticsFailed
              ? 'Diagnósticos indisponíveis. Atualize para tentar novamente.'
              : isDiagnosticsLoading ? 'Consultando diagnósticos…' : ''}
            {diagnostics_data?.timestamp && (
              <> Última leitura: <time dateTime={diagnostics_data.timestamp}>{new Date(diagnostics_data.timestamp).toLocaleString('pt-BR')}</time>.</>
            )}
          </p>
          {!diagnosticsFailed && diagnostics_data && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-border/80 bg-surface/40 px-4 py-3">
              <div className="text-xs text-muted-foreground">API interna do bot</div>
              <div className="mt-1 text-sm font-semibold">
                {diagnostics_data.internalBotApi?.status === 'ok' ? 'OK' : 'Indisponível'}
              </div>
              {diagnostics_data?.internalBotApi?.status === 'down' && diagnostics_data.internalBotApi.error ? (
                <div className="mt-1 text-xs text-muted-foreground">{diagnostics_data.internalBotApi.error}</div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-border/80 bg-surface/40 px-4 py-3">
              <div className="text-xs text-muted-foreground">Inconsistências</div>
              <div className="mt-1 text-sm font-semibold">
                {diagnostics_data.internalBotApi?.status === 'ok' && Array.isArray(diagnostics_data.guilds)
                  ? diagnostics_data.guilds.reduce((sum, guild) => sum + guild.issues.length, 0)
                  : 'Não aferido'}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">Somatório de inconsistências encontradas.</div>
            </div>
          </div>

          )}

          {!diagnosticsFailed && diagnostics_data?.internalBotApi?.status === 'ok' && diagnostics_data.guilds?.length ? (
            <div className="space-y-3">
              {diagnostics_data.guilds
                .filter((g) => (g.issues?.length ?? 0) > 0)
                .slice(0, 20)
                .map((g) => (
                  <div key={g.guildId} className="rounded-2xl border border-border/80 bg-surface/30 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="text-sm font-semibold">{g.guildName}</div>
                      <div className="text-xs text-muted-foreground">{g.issues.length} issue(s)</div>
                    </div>
                    <div className="mt-2 space-y-1">
                      {g.issues.slice(0, 6).map((issue, idx) => (
                        <div key={idx} className="text-xs text-muted-foreground">
                          {issue.message}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              {diagnostics_data.guilds.filter((g) => (g.issues?.length ?? 0) > 0).length > 20 ? (
                <div className="text-xs text-muted-foreground">Mostrando apenas as 20 primeiras guilds com issues.</div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
        </>) },
        { id: "identity", label: "Identidade do bot", description: "Gerencie a presença e a descrição pública.", content: (<>
      <Card className="border-accent/20">
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="lumen-owner-presence" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Rich Presence</h2>
              <div className="mt-1 text-sm text-muted-foreground">
                Configuração global do status do bot (aplica imediatamente).
              </div>
            </div>
            <Button
              type="button"
              onClick={() => savePresenceMutation.mutate()}
              isLoading={savePresenceMutation.isPending}
              disabled={isPresenceLoading}
            >
              Salvar
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex items-center justify-between rounded-2xl border border-border/80 bg-surface/40 px-4 py-3">
              <div>
                <div className="text-sm font-semibold">Ativar presence</div>
                <div className="text-xs text-muted-foreground">Liga/desliga atividades e status</div>
              </div>
              <Switch checked={presence_enabled} onCheckedChange={set_presence_enabled} disabled={isPresenceLoading} label="Presence habilitado" />
            </div>

            <FormField label="Status">
              <Select
                value={presence_status}
                onValueChange={(value) => set_presence_status(value as bot_presence_settings['presenceStatus'])}
                disabled={isPresenceLoading}
                aria-label="Status"
              >
                <option value="online">Online</option>
                <option value="idle">Idle</option>
                <option value="dnd">DND</option>
                <option value="invisible">Invisible</option>
              </Select>
            </FormField>

            <FormField label="Activity type">
              <Select
                value={activity_type ?? ''}
                onValueChange={(value) => set_activity_type((value || null) as bot_presence_settings['activityType'])}
                disabled={isPresenceLoading}
                placeholder="Nenhuma"
                aria-label="Activity type"
              >
                <option value="">Nenhuma</option>
                <option value="playing">Playing</option>
                <option value="listening">Listening</option>
                <option value="watching">Watching</option>
                <option value="competing">Competing</option>
                <option value="streaming">Streaming</option>
              </Select>
            </FormField>

            <FormField label="Activity name">
              <Input
                value={activity_name}
                onChange={(e) => set_activity_name(e.target.value)}
                placeholder="Ex: /help"
                disabled={isPresenceLoading}
              />
            </FormField>

            <FormField label="Activity URL (apenas streaming)" className="md:col-span-2">
              <Input
                value={activity_url}
                onChange={(e) => set_activity_url(e.target.value)}
                placeholder="https://twitch.tv/..."
                disabled={isPresenceLoading}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card className="border-accent/20">
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="lumen-owner-bio" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Bio do bot (Discord)</h2>
              <div className="mt-1 text-sm text-muted-foreground">
                Atualiza o “Sobre mim” do perfil do bot no Discord.
              </div>
            </div>
            <Button
              type="button"
              onClick={() => saveAppDescriptionMutation.mutate()}
              isLoading={saveAppDescriptionMutation.isPending}
              disabled={isAppDescriptionLoading}
            >
              Salvar
            </Button>
          </div>

          <Textarea
            value={app_description}
            onChange={(e) => set_app_description(e.target.value)}
            placeholder="Escreva a bio do bot (máx 4000 caracteres)."
            maxLength={4000}
            disabled={isAppDescriptionLoading}
            aria-label="Bio do bot"
          />

          <div className="text-xs text-muted-foreground">{app_description.trim().length}/4000</div>
        </CardContent>
      </Card>
        </>) },
        { id: "announcement", label: "Comunicados", description: "Prepare e revise anúncios antes de publicar.", content: (<>
      <Card className="border-accent/20">
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 id="lumen-owner-announcement" tabIndex={-1} className="lumen-section-heading lumen-section-target text-base font-semibold">Anúncio global</h2>
              <div className="mt-1 text-sm text-muted-foreground">
                Envia uma mensagem para as guilds filtradas. Preview é obrigatório.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => humanizeAnnouncementMutation.mutate()}
                isLoading={humanizeAnnouncementMutation.isPending}
                disabled={!announcement_content.trim()}
              >
                <Sparkles className="h-4 w-4" />
                Deixar na voz da Yue
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => releaseCheckMutation.mutate()}
                isLoading={releaseCheckMutation.isPending}
              >
                Checar nova versão
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => previewAnnouncementMutation.mutate(announcement_payload)}
                isLoading={previewAnnouncementMutation.isPending}
                disabled={!announcement_content.trim()}
              >
                Preview
              </Button>
              <Button
                type="button"
                onClick={() => executeAnnouncementMutation.mutate()}
                isLoading={executeAnnouncementMutation.isPending}
                disabled={!announcement_preview_current || announcement_confirm !== 'CONFIRMAR' || previewAnnouncementMutation.isPending}
              >
                <Send className="h-4 w-4" />
                Enviar
              </Button>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 bg-surface/40 p-4">
            <h3 className="text-sm font-semibold">Destinatários do anúncio</h3>
            <div className="grid grid-cols-1 gap-3">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, ID ou responsável" aria-label="Buscar destinatários do anúncio" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="lunar-owner-date"><span>Adicionado a partir de</span><Input type="date" value={added_from} onChange={(e) => setAddedFrom(e.target.value)} aria-label="Destinatários adicionados a partir de" /></label>
                <label className="lunar-owner-date"><span>Adicionado até</span><Input type="date" value={added_to} onChange={(e) => setAddedTo(e.target.value)} aria-label="Destinatários adicionados até" /></label>
              </div>
            </div>
            <p className="text-xs text-muted-foreground" aria-live="polite">{isLoading ? 'Carregando servidores…' : `${filtered.length} servidor(es) no filtro local. A prévia confirma os destinatários elegíveis.`}</p>
          </div>

          <Textarea
            value={announcement_content}
            onChange={(e) => set_announcement_content(e.target.value)}
            placeholder="Escreva o anúncio (máx 2000 caracteres)."
            aria-label="Conteúdo do anúncio"
          />

          {releaseCheckMutation.data && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {releaseCheckMutation.data.hasNew ? (
                <>
                  <span>
                    Nova versão detectada: <span className="font-medium text-foreground">{releaseCheckMutation.data.latestTag}</span>
                    {releaseCheckMutation.data.lastAnnouncedTag ? ` (última comunicada: ${releaseCheckMutation.data.lastAnnouncedTag})` : ''}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm" className="h-11 lg:h-9"
                    onClick={() => generateFromReleaseMutation.mutate()}
                    isLoading={generateFromReleaseMutation.isPending}
                  >
                    Gerar comunicado da atualização
                  </Button>
                </>
              ) : (
                <span>Nenhuma versão nova desde {releaseCheckMutation.data.lastAnnouncedTag ?? 'o início'}.</span>
              )}
            </div>
          )}

          <Input
            value={announcement_image_url}
            onChange={(e) => set_announcement_image_url(e.target.value)}
            placeholder="URL da imagem (opcional)"
            aria-label="URL da imagem do anúncio (opcional)"
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-center">
            <Input
              value={announcement_confirm}
              onChange={(e) => set_announcement_confirm(e.target.value)}
              placeholder="Digite CONFIRMAR para habilitar o envio"
              aria-label="Confirmação de envio do anúncio"
            />
            <div className="text-sm text-muted-foreground">
              A confirmação é válida apenas para a prévia atual.
            </div>
          </div>

          {announcement_preview_id && !announcement_preview_current && (
            <p role="status" className="text-sm text-muted-foreground">Prévia desatualizada. Gere uma nova prévia antes de enviar.</p>
          )}

          {announcement_preview && announcement_preview_current && (
            <div className="rounded-2xl border border-border/80 bg-surface/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{announcement_preview.total ?? 0} total</Badge>
                <Badge>{announcement_preview.sendable ?? 0} enviáveis</Badge>
                <Badge>{announcement_preview.skipped ?? 0} puladas</Badge>
              </div>
              <div className="mt-3 text-xs text-muted-foreground">
                Preview ID: <span className="font-mono">{announcement_preview_id}</span>
              </div>
            </div>
          )}

          {announcement_result && (
            <div className="rounded-2xl border border-border/80 bg-surface/40 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{announcement_result.total ?? 0} processadas</Badge>
                <Badge>{announcement_result.sent ?? 0} enviadas</Badge>
                <Badge>{announcement_result.failed ?? 0} falharam</Badge>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
        </>) },
        { id: "guilds", label: "Servidores", description: "Consulte e gerencie os servidores da instalação.", content: (<>
      <div className="lunar-owner-filters">
        <div className="lunar-owner-search relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome, ID da guild ou ownerId"
            aria-label="Buscar guild por nome, ID ou ownerId"
            className="pl-10"
          />
        </div>

        <div className="min-w-0">
          <Select aria-label="Ordenar servidores" value={sort} onValueChange={(value) => setSort(value as typeof sort)}>
            <option value="name_asc">Nome (A-Z)</option>
            <option value="name_desc">Nome (Z-A)</option>
            <option value="added_desc">Mais recentes</option>
            <option value="added_asc">Mais antigas</option>
          </Select>
        </div>

        <label className="lunar-owner-date">
          <span>Adicionado a partir de</span>
          <Input
            type="date"
            value={added_from}
            onChange={(e) => setAddedFrom(e.target.value)}
            aria-label="Filtrar por data de instalação (início)"
          />
        </label>
        <label className="lunar-owner-date">
          <span>Adicionado até</span>
          <Input
            type="date"
            value={added_to}
            onChange={(e) => setAddedTo(e.target.value)}
            aria-label="Filtrar por data de instalação (fim)"
          />
        </label>
      </div>
      <div className="text-sm text-muted-foreground" aria-live="polite">
          {isLoading ? 'Carregando…' : `${filtered.length} servidor(es)`}
      </div>

      {isLoading ? (
        <div className="lunar-owner-guild-grid">
          {Array.from({ length: 9 }).map((_, i) => (
            <Card key={i} className="overflow-hidden">
              <CardContent className="p-5">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="mt-2 h-3 w-1/2" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="lunar-owner-guild-grid">
          {filtered.map((g) => (
            <Card
              key={g.id}
              className="lunar-owner-guild-card group"
            >
              <CardContent className="p-5">
                <div className="flex items-center gap-4">
                  {g.icon ? (
                    <img
                      src={`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png`}
                      alt={g.name}
                      className="h-14 w-14 rounded-2xl"
                    />
                  ) : (
                    <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-border/80 bg-surface/70 text-lg font-semibold">
                      <span className="text-accent">{g.name.charAt(0)}</span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <Link to={`/guild/${g.id}`} className="lunar-owner-guild-name block text-base font-semibold tracking-tight hover:text-accent">
                      {g.name}
                    </Link>
                    <div className="mt-1 break-all text-xs text-muted-foreground">{g.id}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {g.ownerId ? <span className="truncate" title={g.ownerId}>Responsável: @...{g.ownerId.slice(-5)}</span> : null}
                      {format_added_at(g.addedAt) ? <span>Adicionado: {format_added_at(g.addedAt)}</span> : null}
                      {blocked_set.has(g.id) && <span className="font-semibold text-danger">Bloqueado</span>}
                    </div>
                  </div>
                </div>

                <div className="lunar-owner-action-group">
                  <div className="lunar-owner-action-heading">Acessar módulos</div>
                  <div className="lunar-owner-actions" role="group" aria-label={`Módulos de ${g.name}`}>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      navigate(`/guild/${g.id}/overview`)
                    }}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Abrir
                  </Button>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      navigate(`/guild/${g.id}/automod`)
                    }}
                  >
                    <Shield className="h-4 w-4" />
                    AutoMod
                  </Button>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      navigate(`/guild/${g.id}/members`)
                    }}
                  >
                    <Users className="h-4 w-4" />
                    Membros
                  </Button>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      navigate(`/guild/${g.id}/settings`)
                    }}
                  >
                    <Settings className="h-4 w-4" />
                    Configurações
                  </Button>
                  </div>
                </div>
                <div className="lunar-owner-action-group">
                  <div className="lunar-owner-action-heading">Gerenciar servidor</div>
                  <div className="lunar-owner-actions" role="group" aria-label={`Gerenciar ${g.name}`}>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      syncMutation.mutate(g.id)
                    }}
                    title="Atualiza os dados do servidor sem remover registros"
                    isLoading={syncMutation.isPending}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Sincronizar
                  </Button>

                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      const currently_blocked = blocked_set.has(g.id)
                      toggleBlockedMutation.mutate({ guildId: g.id, blocked: !currently_blocked })
                    }}
                    isLoading={toggleBlockedMutation.isPending}
                  >
                    <Ban className="h-4 w-4" />
                    {blocked_set.has(g.id) ? 'Desbloquear' : 'Bloquear'}
                  </Button>

                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="outline"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      if (window.confirm(`Retirar a Yue de “${g.name}”? O bot deixará de funcionar nesse servidor até ser convidado de novo.`)) {
                        leaveGuildMutation.mutate(g.id)
                      }
                    }}
                    title="Retira o bot deste servidor no Discord"
                    isLoading={leaveGuildMutation.isPending}
                  >
                    <LogOut className="h-4 w-4" />
                    Sair
                  </Button>
                  <Button
                    type="button"
                    size="sm" className="lunar-owner-action"
                    variant="ghost"
                    onClick={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      navigator.clipboard
                        .writeText(g.id)
                        .then(() => {
                          toast_success(`ID copiado: ${g.id}`, 'Copiado')
                        })
                        .catch(() => {
                          toast_error('Não foi possível copiar o ID. Verifique as permissões do navegador.', 'Falha ao copiar')
                        })
                    }}
                  >
                    <Crown className="h-4 w-4" />
                    Copiar ID
                  </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && filtered.length === 0 && (
        <Card>
          <CardContent className="p-6 text-center">
            <div className="text-base font-semibold">Nenhum servidor encontrado</div>
            <div className="mt-2 text-sm text-muted-foreground">
              Ajuste o filtro de busca ou verifique se o bot já sincronizou os servidores no banco.
            </div>
          </CardContent>
        </Card>
      )}
        </>) }
      ]} />
    </div>
  )
}
