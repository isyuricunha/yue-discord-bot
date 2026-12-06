import { WorkspaceTabs } from '../components/ui/workspace_tabs'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import axios from 'axios'
import { BrainCircuit, Plus, Save, X } from 'lucide-react'

import { getApiUrl } from '../env'
import { Badge, Button, Card, CardContent, ErrorState, Input, Select, Skeleton, Switch, PageHeader, ModuleLayout } from '../components/ui'
import { action_label, ai_level_label, type automod_action, type ai_moderation_level } from '../lib/automod'
import { UnsavedChangesGuard } from '../components/layout/unsaved_changes_guard'
import { useConfigDraft } from '../lib/use_config_draft'
import { useGuildSettingsSave } from '../lib/use_guild_settings_save'

const API_URL = getApiUrl()

type api_role = {
  id: string
  name: string
  color: number
  position: number
  managed: boolean
}

type guild_config = {
  muteRoleId?: string | null
  muteRoleIds?: string[]

  aiModerationEnabled?: boolean
  aiModerationAction?: string
  aiModerationLevel?: string
  aiModerationThresholds?: Record<string, number>
}

type automod_config_response = { success: boolean; config: guild_config }

const defaults = {
  muteRoleIds: [] as string[],
  aiModerationEnabled: false as boolean,
  aiModerationAction: 'delete' as automod_action,
  aiModerationLevel: 'medio' as ai_moderation_level,
  aiModerationThresholds: {} as Record<string, number>,
}
type moderation_settings = typeof defaults

function editableSettings(config: guild_config): moderation_settings {
  const roleIds = (config.muteRoleIds ?? []).filter(Boolean)
  return {
    muteRoleIds: roleIds.length ? roleIds : config.muteRoleId ? [config.muteRoleId] : [],
    aiModerationEnabled: Boolean(config.aiModerationEnabled),
    aiModerationAction: (config.aiModerationAction as automod_action) ?? defaults.aiModerationAction,
    aiModerationLevel: (config.aiModerationLevel as ai_moderation_level) ?? defaults.aiModerationLevel,
    aiModerationThresholds: config.aiModerationThresholds ?? {},
  }
}

const openai_categories = [
  'harassment',
  'harassment/threatening',
  'hate',
  'hate/threatening',
  'illicit',
  'illicit/violent',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
  'sexual',
  'sexual/minors',
  'violence',
  'violence/graphic',
] as const

export default function ModerationPage() {
  const { guildId } = useParams()

  const queryKey = ['automod-config', guildId] as const
  const {
    data: config_data,
    isLoading: is_config_loading,
    isError: is_config_error,
    refetch: refetch_config,
  } = useQuery({
    queryKey,
    queryFn: async ({ signal }) => (await axios.get<automod_config_response>(`${API_URL}/api/guilds/${guildId}/automod-config`, { signal })).data,
  })

  const baseline = useMemo(() => config_data?.config ? editableSettings(config_data.config) : undefined, [config_data?.config])
  const { config, setConfig, changes, hasChanges: has_changes, clearDraft } = useConfigDraft(baseline, defaults)
  const { muteRoleIds: mute_role_ids, aiModerationEnabled: ai_enabled, aiModerationAction: ai_action,
    aiModerationLevel: ai_level, aiModerationThresholds: ai_thresholds } = config

  const { data: roles_data, isLoading: is_roles_loading } = useQuery({
    queryKey: ['roles', guildId],
    queryFn: async () => {
      const response = await axios.get(`${API_URL}/api/guilds/${guildId}/roles`)
      return response.data as { success: boolean; roles: api_role[] }
    },
  })

  const available_roles = useMemo(() => {
    const roles = roles_data?.roles ?? []
    return roles
      .filter((r) => !r.managed)
      .slice()
      .sort((a, b) => b.position - a.position)
  }, [roles_data])

  const [mute_role_picker, set_mute_role_picker] = useState('')
  const set_ai_thresholds = (update: (current: Record<string, number>) => Record<string, number>) => {
    setConfig(current => ({ ...current, aiModerationThresholds: update(current.aiModerationThresholds) }))
  }

  const mute_roles = useMemo(() => {
    const by_id = new Map(available_roles.map((r) => [r.id, r]))
    return mute_role_ids
      .map((id) => by_id.get(id))
      .filter((r): r is api_role => Boolean(r))
  }, [available_roles, mute_role_ids])

  const add_mute_role = (role_id: string) => {
    const trimmed = role_id.trim()
    if (!trimmed) return
    setConfig(current => current.muteRoleIds.includes(trimmed) ? current : { ...current, muteRoleIds: [...current.muteRoleIds, trimmed] })
    set_mute_role_picker('')
  }

  const remove_mute_role = (role_id: string) => {
    setConfig(current => ({ ...current, muteRoleIds: current.muteRoleIds.filter(id => id !== role_id) }))
  }

  const saveMutation = useGuildSettingsSave<automod_config_response, Partial<moderation_settings>>(
    queryKey, `${API_URL}/api/guilds/${guildId}/automod-config`, clearDraft,
  )
  return (
    <ModuleLayout maxWidth="4xl" className="lumen-workspace lumen-rules">
      <UnsavedChangesGuard dirty={has_changes} saving={saveMutation.isPending} />
      <PageHeader
        icon={BrainCircuit}
        title="Moderação"
        description="Configurações de punição e automação"
      >
        <div className="flex items-center gap-2">
          {has_changes && <Badge>Alterações pendentes</Badge>}
          <Button
            onClick={() => saveMutation.mutate(changes)}
            isLoading={saveMutation.isPending}
            disabled={is_config_loading || is_config_error || is_roles_loading || !has_changes}
            className="shrink-0"
          >
            <Save className="h-4 w-4" />
            <span>Salvar</span>
          </Button>
        </div>
      </PageHeader>

      {is_config_error && (
        <ErrorState
          title="Falha ao carregar configurações"
          description="Não foi possível carregar os dados do servidor."
          onAction={() => void refetch_config()}
        />
      )}

      <fieldset className="contents" disabled={saveMutation.isPending}>
      <WorkspaceTabs label="Moderação" panels={[
        { id: "roles", label: "Cargos de moderação", description: "Defina os cargos sincronizados com o estado de timeout dos membros.", content: (<>
      <Card>
        <CardContent className="space-y-6 p-6">
          <div>
            <h2 id="lumen-moderation-roles" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Cargos</h2>
            <div className="mt-4">
              <div className="text-sm font-medium">Cargos de mute</div>
              <div className="mt-2">
                {is_roles_loading ? (
                  <Skeleton className="h-11 w-full" />
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {mute_role_ids.length === 0 ? (
                        <Badge>Desativado</Badge>
                      ) : (
                        mute_roles.map((role) => (
                          <Badge key={role.id} className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: `#${role.color.toString(16).padStart(6, '0')}` }}
                            />
                            <span>{role.name}</span>
                            <button
                              type="button"
                              onClick={() => remove_mute_role(role.id)}
                              className="text-muted-foreground hover:text-foreground"
                              aria-label={`Remover ${role.name}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </Badge>
                        ))
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Select value={mute_role_picker} onValueChange={(value) => set_mute_role_picker(value)}>
                        <option value="">Selecionar cargo</option>
                        {available_roles
                          .filter((r) => !mute_role_ids.includes(r.id))
                          .map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!mute_role_picker}
                        onClick={() => add_mute_role(mute_role_picker)}
                        className="shrink-0"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Adicionar</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                Se configurado, o bot sincroniza automaticamente estes cargos com o estado de timeout do usuário.
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
        </>) },
        { id: "ai", label: "Moderação por IA", description: "Configure a assistência automática e suas regras.", content: (<>
      <Card>
        <CardContent className="space-y-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrainCircuit className="h-5 w-5 text-accent" />
              <div>
                <h2 id="lumen-moderation-ai" tabIndex={-1} className="lumen-section-heading lumen-section-target text-sm font-semibold">Moderação por IA</h2>
                <div className="text-xs text-muted-foreground">Analisa texto e imagens automaticamente</div>
              </div>
            </div>
            <Switch
              checked={ai_enabled}
              onCheckedChange={(checked) => setConfig({ ...config, aiModerationEnabled: checked })}
              label="Habilitar"
              disabled={is_config_loading || is_config_error}
            />
          </div>

          {ai_enabled && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <div className="text-sm font-medium">Ação</div>
                  <div className="mt-2">
                    <Select value={ai_action} onValueChange={(value) => setConfig({ ...config, aiModerationAction: value as automod_action })}>
                      <option value="delete">Deletar</option>
                      <option value="warn">Avisar</option>
                      <option value="mute">Silenciar</option>
                      <option value="kick">Expulsar</option>
                      <option value="ban">Banir</option>
                    </Select>
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">{action_label[ai_action]}</div>
                </div>

                <div>
                  <div className="text-sm font-medium">Nível</div>
                  <div className="mt-2">
                    <Select value={ai_level} onValueChange={(value) => setConfig({ ...config, aiModerationLevel: value as ai_moderation_level })}>
                      <option value="permissivo">{ai_level_label.permissivo}</option>
                      <option value="brando">{ai_level_label.brando}</option>
                      <option value="medio">{ai_level_label.medio}</option>
                      <option value="rigoroso">{ai_level_label.rigoroso}</option>
                      <option value="maximo">{ai_level_label.maximo}</option>
                    </Select>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-sm font-medium">Overrides por categoria (0.00–1.00)</div>
                <div className="mt-2 text-xs text-muted-foreground">
                  Deixe em branco para usar o valor padrão do nível. Valores são "score" do OpenAI: quanto menor, mais rígido.
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {openai_categories.map((category) => {
                    const value = ai_thresholds[category]
                    return (
                      <div key={category} className="rounded-xl border border-border/70 bg-surface/40 px-4 py-3">
                        <div className="text-xs font-medium text-muted-foreground">{category}</div>
                        <div className="mt-2 flex items-center gap-2">
                          <Input
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            value={value === undefined ? '' : String(value)}
                            onChange={(e) => {
                              const raw = e.target.value
                              set_ai_thresholds((prev) => {
                                const next = { ...prev }
                                if (!raw.trim()) {
                                  delete next[category]
                                  return next
                                }
                                const parsed = Number.parseFloat(raw)
                                if (Number.isNaN(parsed)) return next
                                next[category] = parsed
                                return next
                              })
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              set_ai_thresholds((prev) => {
                                const next = { ...prev }
                                delete next[category]
                                return next
                              })
                            }
                          >
                            <span>Limpar</span>
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-accent/20">
        <CardContent className="p-6 text-sm text-muted-foreground">
          <div className="space-y-2">
            <div>
              <span className="font-semibold text-foreground">Nota:</span> Alterações podem levar alguns segundos para refletir no bot.
            </div>
            <div>
              <span className="font-semibold text-foreground">Dica:</span> Para obter IDs no Discord, ative o modo desenvolvedor e use “Copiar ID”.
            </div>
          </div>
        </CardContent>
      </Card>
        </>) }
      ]} />
      </fieldset>
    </ModuleLayout>
  )
}