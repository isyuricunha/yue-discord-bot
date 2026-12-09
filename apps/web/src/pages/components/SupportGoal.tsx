import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { Heart, Save } from 'lucide-react'
import { defaultSupportGoal, supportGoalProgress, supportGoalSchema, type SupportGoalInput } from '@yuebot/shared'
import { getApiUrl } from '../../env'
import { Button, Card, CardContent, FormField, Input, Select, Skeleton, Switch, Textarea } from '../../components/ui'
import { toast_error, toast_success } from '../../store/toast'

type Plan = { id: string; name: string; roleId: string }
type Channel = { id: string; name: string; type: number }
type GoalResponse = { goal: SupportGoalInput & { lastError?: string | null; messageId?: string | null; publishedChannelId?: string | null; lastSyncedAt?: string | null }; count: number }

export function SupportGoal({ guildId, plans }: { guildId: string; plans: Plan[] }) {
  const queryClient = useQueryClient()
  const base = getApiUrl() + '/api/guilds/' + guildId
  const queryKey = ['support-goal', guildId]
  const goal = useQuery({
    queryKey, queryFn: async () => (await axios.get<GoalResponse>(base + '/support/goal')).data,
    refetchInterval: 60000,
  })
  const channels = useQuery({
    queryKey: ['channels', guildId],
    queryFn: async () => (await axios.get<{ channels: Channel[] }>(base + '/channels')).data,
  })
  const [draft, setDraft] = useState<SupportGoalInput | null>(null)
  const settings = draft ?? goal.data?.goal ?? defaultSupportGoal
  const update = (patch: Partial<SupportGoalInput>) => setDraft({
    enabled: settings.enabled, channelId: settings.channelId, title: settings.title,
    description: settings.description, supporterLabel: settings.supporterLabel,
    target: settings.target, accentColor: settings.accentColor, roleIds: settings.roleIds,
    buttonUrl: settings.buttonUrl, pinMessage: settings.pinMessage, ...patch,
  })
  const submittedDraft = useRef<SupportGoalInput | null>(null)
  const save = useMutation({
    mutationFn: async () => {
      submittedDraft.current = draft
      const parsed = supportGoalSchema.safeParse(draft)
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Configuração inválida')
      return (await axios.put<GoalResponse>(base + '/support/goal', parsed.data)).data
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      setDraft(current => current === submittedDraft.current ? null : current)
      toast_success('Meta salva. A Yue sincronizará o canal automaticamente.')
    },
    onError: error => toast_error(axios.isAxiosError(error) ? error.response?.data?.error ?? 'Erro ao salvar meta' : error.message),
  })
  const roles = [...new Map(plans.map(plan => [plan.roleId, plan.name])).entries()]
  // Never allow a draft to be initialized from defaults while the saved
  // settings are still unknown. An early edit could overwrite the entire goal.
  if (!goal.data) {
    return (
      <Card><CardContent className="space-y-3 p-6">
        <div className="text-sm font-semibold">Meta de apoiadores</div>
        {goal.isError ? <div role="alert">Não foi possível carregar a meta. <Button variant="ghost" onClick={() => goal.refetch()}>Tentar novamente</Button></div> : <Skeleton className="h-40 w-full" />}
      </CardContent></Card>
    )
  }
  const count = goal.data.count
  const progress = supportGoalProgress(count, settings.target)
  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold"><Heart className="h-4 w-4 text-accent" /> Meta de apoiadores</div>
            <p className="mt-1 text-xs text-muted-foreground">Uma mensagem permanente com o progresso dos benefícios ativos, atualizada automaticamente.</p>
          </div>
          <Switch checked={settings.enabled} onCheckedChange={enabled => update({ enabled })} label="Meta habilitada" />
        </div>
        {goal.isError ? <div className="text-sm text-muted-foreground">Não foi possível carregar a meta. <Button variant="ghost" onClick={() => goal.refetch()}>Tentar novamente</Button></div> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <FormField label="Canal de publicação">
              <Select disabled={channels.isPending || channels.isError} value={settings.channelId ?? ''} onValueChange={channelId => update({ channelId: channelId || null })} aria-label="Canal da meta">
                <option value="">Selecione um canal</option>
                {(channels.data?.channels ?? []).filter(c => c.type === 0 || c.type === 5).map(c => <option key={c.id} value={c.id}>#{c.name}</option>)}
              </Select>
            </FormField>
              {channels.isError && <div role="alert" className="text-xs text-muted-foreground">Não foi possível carregar os canais. <Button variant="ghost" size="sm" onClick={() => channels.refetch()}>Tentar novamente</Button></div>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Meta"><Input type="number" min={1} max={1000000} value={settings.target} onChange={e => update({ target: Number(e.target.value) })} /></FormField>
              <FormField label="Nome dos apoiadores"><Input maxLength={40} value={settings.supporterLabel} onChange={e => update({ supporterLabel: e.target.value })} /></FormField>
            </div>
            <FormField label="Título"><Input maxLength={100} value={settings.title} onChange={e => update({ title: e.target.value })} /></FormField>
            <FormField label="Descrição"><Textarea maxLength={500} value={settings.description} onChange={e => update({ description: e.target.value })} /></FormField>
            <FormField label="Cor da mensagem"><Input type="color" value={settings.accentColor} onChange={e => update({ accentColor: e.target.value })} /></FormField>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Planos contabilizados</legend>
              <p className="text-xs text-muted-foreground">Sem seleção, todos os benefícios válidos são contabilizados. Planos com o mesmo cargo são agrupados.</p>
              {roles.map(([id, name]) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.roleIds.includes(id)} onChange={e => update({ roleIds: e.target.checked ? [...settings.roleIds, id] : settings.roleIds.filter(role => role !== id) })} />{name}</label>)}
            </fieldset>
            <FormField label="Link de apoio (opcional)"><Input type="url" placeholder="https://..." value={settings.buttonUrl ?? ''} onChange={e => update({ buttonUrl: e.target.value || null })} /></FormField>
            <Switch checked={settings.pinMessage} onCheckedChange={pinMessage => update({ pinMessage })} label="Fixar mensagem no canal" />
          </div>
          <div className="min-w-0 space-y-3">
            <div className="text-xs font-medium text-muted-foreground">Prévia no Discord · contagem da meta salva</div>
            <div className="space-y-4 rounded-xl border border-border bg-surface/60 p-5 break-words" style={{ borderLeftColor: settings.accentColor, borderLeftWidth: 4 }}>
              <div className="text-lg font-semibold">💜 {settings.title}</div>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{settings.description}</p>
              <div className="border-t border-border pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="lumen-goal-value tabular-nums">{count} / {settings.target}</span><span className="text-sm tabular-nums">{progress.percent}%</span></div>
                <div className="text-sm text-muted-foreground">{settings.supporterLabel}</div>
                <div className="lumen-goal-track mt-3 overflow-hidden rounded-full bg-surface" role="progressbar" aria-label="Progresso da meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.ratio * 100)}>
                  <div className="lumen-goal-fill h-full rounded-full" style={{ width: (progress.ratio * 100) + '%', backgroundColor: settings.accentColor }} />
                </div>
              </div>
              <p className="text-sm">{progress.achieved ? '🎉 Meta alcançada! Obrigado por fazer parte dessa história.' : 'Faltam ' + progress.remaining + ' para atingirmos a meta!'}</p>
              <p className="border-t border-border pt-3 text-xs text-muted-foreground">Obrigado pelo apoio! • Atualizado automaticamente pela Yue</p>
              {settings.buttonUrl ? <div className="rounded-lg border border-border px-3 py-2 text-sm font-medium">Apoiar a comunidade</div> : <p className="text-xs text-muted-foreground">Use /apoiar para conhecer os planos disponíveis.</p>}
            </div>
            {goal.data?.goal.lastError && <p role="status" className="text-sm text-muted-foreground">{goal.data.goal.lastError}</p>}
            {goal.data?.goal.messageId && goal.data.goal.publishedChannelId && (
              <a className="text-sm text-accent underline" href={'https://discord.com/channels/' + guildId + '/' + goal.data.goal.publishedChannelId + '/' + goal.data.goal.messageId} target="_blank" rel="noreferrer">Abrir mensagem no Discord</a>
            )}
          </div>
        </div>
        <Button type="button" aria-label="Salvar meta" onClick={() => save.mutate()} isLoading={save.isPending} disabled={!draft || goal.isLoading || goal.isError}><Save className="h-4 w-4" />Salvar meta</Button>
      </CardContent>
    </Card>
  )
}
