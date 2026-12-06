import { WorkspaceTabs } from '../components/ui/workspace_tabs'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'

import { getApiUrl } from '../env'
import { Button, Card, CardContent, Select, Switch } from '../components/ui'
import { toast_error, toast_success } from '../store/toast'

const API_URL = getApiUrl()

type model = { id: string; group: string; label: string }
export type custom_provider_reasoning_mode = 'omit' | 'none' | 'minimal' | 'low' | 'medium' | 'high'
type local_test_status = 'Não testado' | 'Testando' | 'Testado com sucesso' | 'Último teste falhou'

type panel_ai_response = {
  settings: {
    customModel: string | null
    customReasoningMode: custom_provider_reasoning_mode
    sensitiveContextEnabled: boolean
  }
  runtimes: { customProviderConfigured: boolean }
  catalog: { models: model[]; syncedAt: string | null; error: string | null; refreshing: boolean }
}

export default function OwnerPanelAiPage() {
  const queryClient = useQueryClient()
  const [model, setModel] = useState('')
  const [reasoningMode, setReasoningMode] = useState<custom_provider_reasoning_mode>('omit')
  const [sensitive, setSensitive] = useState(false)
  const [testStatus, setTestStatus] = useState<local_test_status>('Não testado')

  const settingsQuery = useQuery({
    queryKey: ['owner', 'panel-ai'],
    queryFn: async () => (await axios.get(`${API_URL}/api/owner/panel-ai`)).data as panel_ai_response,
    refetchInterval: (query) => (query.state.data?.catalog.refreshing ? 3_000 : false),
  })

  useEffect(() => {
    const settings = settingsQuery.data?.settings
    if (!settings) return
    setModel(settings.customModel ?? '')
    setReasoningMode(settings.customReasoningMode ?? 'omit')
    setSensitive(settings.sensitiveContextEnabled)
  }, [settingsQuery.data])

  // Capture current form values at click time, not a potentially stale mutation closure.
  const save = useMutation({
    mutationFn: async (settings: panel_ai_response['settings']) =>
      axios.put(`${API_URL}/api/owner/panel-ai`, settings),
    onSuccess: () => {
      toast_success('Configuração do assistente atualizada.', 'Owner')
      queryClient.invalidateQueries({ queryKey: ['owner', 'panel-ai'] })
    },
    onError: (error: any) => toast_error(error.response?.data?.error || 'Não foi possível salvar.', 'Owner'),
  })

  const refresh = useMutation({
    mutationFn: async () => axios.post(`${API_URL}/api/owner/panel-ai/catalog/refresh`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['owner', 'panel-ai'] }),
    onError: (error: any) => toast_error(error.response?.data?.error || 'Não foi possível atualizar a lista.', 'Owner'),
  })

  const testPrimary = useMutation({
    mutationFn: async () => axios.post(`${API_URL}/api/owner/panel-ai/test`, { target: 'primary' }),
    onSuccess: (response) => {
      toast_success(`Teste principal concluído em ${response.data.result.latencyMs} ms.`, 'Owner')
    },
    onError: (error: any) => toast_error(error.response?.data?.error || 'Teste falhou.', 'Owner'),
  })

  const testCustom = useMutation({
    mutationFn: async () => {
      setTestStatus('Testando')
      return axios.post(`${API_URL}/api/owner/panel-ai/test`, {
        target: 'custom',
        customModel: model,
        customReasoningMode: reasoningMode,
      })
    },
    onSuccess: (response) => {
      setTestStatus('Testado com sucesso')
      toast_success(`Teste do modelo concluído em ${response.data.result.latencyMs} ms.`, 'Owner')
    },
    onError: (error: any) => {
      setTestStatus('Último teste falhou')
      toast_error(error.response?.data?.error || 'Teste falhou.', 'Owner')
    },
  })

  const data = settingsQuery.data
  const customConfigured = data?.runtimes.customProviderConfigured ?? false

  type panel_ai_metrics_response = {
  success: true
  metrics: {
    since: string
    turns: { total: number; ok: number; failed: number; avgLatencyMs: number | null; maxLatencyMs: number | null; latencySampleCount?: number; latencySampleLimit?: number }
  }
}

const metricsQuery = useQuery({
    queryKey: ['owner', 'panel-ai', 'metrics'],
    queryFn: async () => (await axios.get(`${API_URL}/api/owner/panel-ai/metrics`)).data as panel_ai_metrics_response,
    refetchInterval: 30_000,
  })
  const metrics = metricsQuery.data?.metrics

  return (
    <div className="lumen-workspace lumen-insights mx-auto w-full max-w-4xl space-y-6">
      <div>
        <h1 className="lumen-page-title">Assistente do Painel</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Runtime global, exclusivo do Owner. Alterações reiniciam as conversas ativas.
        </p>
      </div>

      <WorkspaceTabs label="Assistente do painel" panels={[
        { id: "health", label: "Uso e saúde", description: "Acompanhe contadores e indicadores do runtime.", content: (<>
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-semibold">Uso e saúde</div>
            <Button variant="outline" size="sm" onClick={() => void metricsQuery.refetch()} disabled={metricsQuery.isFetching}>
              Atualizar
            </Button>
          </div>

          {metricsQuery.isError ? (
            <p role="alert" className="text-sm text-muted-foreground">Métricas indisponíveis. Use Atualizar para tentar novamente.{metricsQuery.dataUpdatedAt > 0 && <> Última leitura: {new Date(metricsQuery.dataUpdatedAt).toLocaleString('pt-BR')}.</>}</p>
          ) : !metrics ? (
            <div className="text-sm text-muted-foreground">{metricsQuery.isFetching ? 'Carregando ...' : 'Sem dados de uso.'}</div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <div className="text-2xl font-semibold tracking-tight">{metrics.turns.total}</div>
                  <div className="text-muted-foreground text-xs">turnos processados</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold tracking-tight">{metrics.turns.failed}</div>
                  <div className="text-muted-foreground text-xs">falharam</div>
                </div>
                <div>
                  <div className="text-sm font-medium">{metrics.turns.avgLatencyMs !== null ? `${metrics.turns.avgLatencyMs} ms` : '—'}</div>
                  <div className="text-muted-foreground text-xs">latência média</div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <div className="text-sm font-medium">{metrics.turns.maxLatencyMs !== null ? `${metrics.turns.maxLatencyMs} ms` : '—'}</div>
                  <div className="text-muted-foreground text-xs">latência máxima</div>
                </div>
              </div>

              <p className="text-muted-foreground text-xs">
                Contadores desde {new Date(metrics.since).toLocaleString('pt-BR')} (reiniciam com o processo da API).
                {' '}{metrics.turns.latencySampleCount !== undefined && metrics.turns.latencySampleLimit !== undefined
                  ? `Latência média e máxima: ${metrics.turns.latencySampleCount} amostra(s) mais recente(s), até ${metrics.turns.latencySampleLimit}.`
                  : 'A API não informou o tamanho da amostra de latência.'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
        </>) },
        { id: "runtime", label: "Runtime e modelos", description: "Gerencie a configuração global e os testes manuais.", content: (<>
      <Card>
        <CardContent className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold">Runtime OpenAI-Compatible</div>
              <div className="text-sm text-muted-foreground">
                {customConfigured ? 'Configurado por ambiente' : 'Não configurado'}
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => refresh.mutate()}
              isLoading={refresh.isPending}
              disabled={!customConfigured}
            >
              Atualizar modelos
            </Button>
          </div>

          {data?.catalog.error && (
            <p className="text-sm text-destructive">A lista anterior foi mantida: {data.catalog.error}</p>
          )}

          <div className="space-y-4 border-t border-border pt-4">
            <div className="space-y-2">
              <label htmlFor="select-custom-model" className="text-sm font-medium">
                Modelo
              </label>
              <Select
                id="select-custom-model"
                aria-label="Modelo"
                value={model}
                onValueChange={(val) => {
                  setModel(val)
                  setTestStatus('Não testado')
                }}
                placeholder="Selecione um modelo"
              >
                <option value="" disabled>
                  Selecione um modelo
                </option>
                {(data?.catalog.models ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.group} · {item.label} — {item.id}
                  </option>
                ))}
              </Select>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">O seletor tem busca. O ID é enviado sem alteração.</span>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="select-reasoning-mode" className="text-sm font-medium">
                Configuração de raciocínio
              </label>
              <Select
                id="select-reasoning-mode"
                aria-label="Configuração de raciocínio"
                value={reasoningMode}
                onValueChange={(val) => {
                  setReasoningMode(val as custom_provider_reasoning_mode)
                  setTestStatus('Não testado')
                }}
              >
                <option value="omit">Padrão do modelo — não enviar parâmetro</option>
                <option value="none">Desativado</option>
                <option value="minimal">Mínimo</option>
                <option value="low">Baixo</option>
                <option value="medium">Médio</option>
                <option value="high">Alto</option>
              </Select>
              <p className="text-xs text-muted-foreground">
                A compatibilidade depende do modelo selecionado. &quot;Padrão do modelo&quot; não envia o parâmetro de raciocínio. Use o botão de teste antes de salvar uma combinação desconhecida.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
            <div>
              <div className="font-semibold">Contexto sensível</div>
              <div className="text-sm text-muted-foreground">
                Desativado por padrão. Qualquer envio ainda exige confirmação explícita do usuário.
              </div>
            </div>
            <Switch label="Contexto sensível" checked={sensitive} onCheckedChange={setSensitive} />
          </div>

          <div className="text-xs text-muted-foreground">
            Status do teste local: <span className="font-medium text-foreground">{testStatus}</span>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button
              onClick={() => save.mutate({
                customModel: model || null,
                customReasoningMode: reasoningMode,
                sensitiveContextEnabled: sensitive,
              })}
              isLoading={save.isPending}
              disabled={!model || !customConfigured}
            >
              Salvar configuração
            </Button>
            <Button
              variant="outline"
              onClick={() => testPrimary.mutate()}
              isLoading={testPrimary.isPending}
            >
              Testar runtime
            </Button>
            <Button
              variant="outline"
              onClick={() => testCustom.mutate()}
              isLoading={testCustom.isPending}
              disabled={!model || !customConfigured}
            >
              Testar modelo selecionado
            </Button>
          </div>
        </CardContent>
      </Card>
        </>) }
      ]} />
    </div>
  )
}
