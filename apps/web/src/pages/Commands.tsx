import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { ArrowLeft, Search, TerminalSquare } from 'lucide-react'

import { getApiUrl } from '../env'
import { Button, Card, CardContent, ErrorState, Input, Skeleton, Switch } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

type api_command = {
  name: string
  json: any
}

type api_response = {
  success: boolean
  slashCommands: api_command[]
  contextMenuCommands: api_command[]
}

type api_command_override = {
  commandType: 'slash' | 'context'
  commandName: string
  enabled: boolean
}

type commands_config_response = {
  success: boolean
  overrides: api_command_override[]
}

function command_description(cmd: api_command): string {
  const json = cmd.json
  const desc = typeof json?.description === 'string' ? json.description : ''
  return desc
}

export default function CommandsPage() {
  const { guildId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [query, setQuery] = useState('')

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['commands', guildId],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/commands`)
      return res.data as api_response
    },
  })

  const {
    data: commands_config_data,
    isLoading: is_commands_config_loading,
    isError: is_commands_config_error,
    refetch: refetch_commands_config,
  } = useQuery({
    queryKey: ['commands-config', guildId],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/guilds/${guildId}/commands-config`)
      return res.data as commands_config_response
    },
  })

  const update_overrides_mutation = useMutation({
    mutationFn: async (overrides: api_command_override[]) => {
      return axios.put(`${API_URL}/api/guilds/${guildId}/commands-config`, { overrides })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['commands-config', guildId] })
      toast_success('Configuração de comandos atualizada')
    },
    onError: () => {
      toast_error('Erro ao atualizar configuração de comandos')
    },
  })

  const q = query.trim().toLowerCase()

  const filtered_slash = useMemo(() => {
    const list = data?.slashCommands ?? []
    if (!q) return list
    return list.filter((c) => {
      const hay = `${c.name} ${command_description(c)}`.toLowerCase()
      return hay.includes(q)
    })
  }, [data?.slashCommands, q])

  const filtered_context = useMemo(() => {
    const list = data?.contextMenuCommands ?? []
    if (!q) return list
    return list.filter((c) => {
      const hay = `${c.name}`.toLowerCase()
      return hay.includes(q)
    })
  }, [data?.contextMenuCommands, q])

  const overrides_map = useMemo(() => {
    const map = new Map<string, boolean>()
    for (const ov of commands_config_data?.overrides ?? []) {
      map.set(`${ov.commandType}:${ov.commandName}`, ov.enabled)
    }
    return map
  }, [commands_config_data?.overrides])

  function is_enabled(command_type: 'slash' | 'context', name: string): boolean {
    const value = overrides_map.get(`${command_type}:${name}`)
    return value ?? true
  }

  function update_enabled(command_type: 'slash' | 'context', name: string, enabled: boolean) {
    const existing = commands_config_data?.overrides ?? []
    const next: api_command_override[] = [...existing]

    const idx = next.findIndex((ov) => ov.commandType === command_type && ov.commandName === name)
    if (idx >= 0) {
      next[idx] = { ...next[idx], enabled }
    } else {
      next.push({ commandType: command_type, commandName: name, enabled })
    }

    update_overrides_mutation.mutate(next)
  }

  return (
    <div className="lunar-command-library lumen-workspace lumen-ledger mx-auto w-full max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button aria-label="Voltar" variant="ghost" size="sm" onClick={() => navigate(`/guild/${guildId}/overview`)} className="h-11 lg:h-10">
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Voltar</span>
          </Button>
          <div>
            <h1 className="lumen-page-title text-foreground">Comandos</h1>
            <div className="mt-1 text-sm text-muted-foreground">Lista de comandos carregados no bot</div>
          </div>
        </div>
      </div>

      {isError && (
        <ErrorState
          title="Erro ao carregar comandos"
          description="Não foi possível carregar a lista de comandos."
          onAction={() => void refetch()}
        />
      )}

      {is_commands_config_error && (
        <ErrorState
          title="Erro ao carregar configuração de comandos"
          description="Não foi possível carregar a configuração (enable/disable) de comandos."
          onAction={() => void refetch_commands_config()}
        />
      )}

      <Card className="border-accent/20">
        <CardContent className="lunar-command-library-content space-y-4 p-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nome/descrição" aria-label="Buscar comando por nome ou descrição" className="pl-9" />
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="lumen-section-heading">Slash Commands</h2>
                  <span className="rounded-full bg-surface/60 px-2 py-0.5 text-[11px] text-muted-foreground border border-border/60">{filtered_slash.length}</span>
                </div>
                {filtered_slash.length === 0 ? (
                  <div className="text-sm text-muted-foreground">Nenhum comando encontrado.</div>
                ) : (
                  <div className="space-y-2">
                    {filtered_slash.map((cmd) => (
                      <div key={cmd.name} className="lumen-command-row">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <TerminalSquare className="h-4 w-4 text-accent" />
                              <div className="truncate text-sm font-semibold">/{cmd.name}</div>
                            </div>
                            {command_description(cmd) ? (
                              <div className="mt-1 text-xs text-muted-foreground">{command_description(cmd)}</div>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <Switch
                              checked={is_enabled('slash', cmd.name)}
                              onCheckedChange={(checked) => update_enabled('slash', cmd.name, checked)}
                              disabled={is_commands_config_loading || update_overrides_mutation.isPending}
                              label={`Habilitar /${cmd.name}`}
                            />
                          </div>
                        </div>

                        <details className="lumen-command-details"><summary>Estrutura do comando (JSON)</summary><pre className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-surface/60 p-3 text-xs text-foreground">
                          {JSON.stringify(cmd.json, null, 2)}
                        </pre></details>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="lumen-section-heading">Menu de Contexto</h2>
                  <span className="rounded-full bg-surface/60 px-2 py-0.5 text-[11px] text-muted-foreground border border-border/60">{filtered_context.length}</span>
                </div>
                {filtered_context.length === 0 ? (
                  <div className="text-sm text-muted-foreground">Nenhum comando encontrado.</div>
                ) : (
                  <div className="space-y-2">
                    {filtered_context.map((cmd) => (
                      <div key={cmd.name} className="lumen-command-row">
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-sm font-semibold">{cmd.name}</div>
                          <Switch
                            checked={is_enabled('context', cmd.name)}
                            onCheckedChange={(checked) => update_enabled('context', cmd.name, checked)}
                            disabled={is_commands_config_loading || update_overrides_mutation.isPending}
                            label={`Habilitar comando de contexto ${cmd.name}`}
                          />
                        </div>

                        <details className="lumen-command-details"><summary>Estrutura do comando (JSON)</summary><pre className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-surface/60 p-3 text-xs text-foreground">
                          {JSON.stringify(cmd.json, null, 2)}
                        </pre></details>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
