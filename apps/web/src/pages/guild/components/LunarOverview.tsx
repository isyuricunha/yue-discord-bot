import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, BarChart3, Bot, ChevronRight, CircleAlert, Crown, Heart, Server, Settings, Shield, Sparkles, Trophy, Users } from 'lucide-react'
import { useBotStats } from '../../../hooks/useBotStats'
import { get_modlog_action_label } from '../../../lib/modlog'
import { useGuildStats } from '../hooks/useGuildStats'
import type { GuildStats } from '../hooks/useGuildStats'
import type { Guild } from '../types'

const number = (value: number | undefined) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('pt-BR') : '—'

function MemberChart({ data }: { data: NonNullable<GuildStats['chartData']> }) {
  const gradient = useId()
  const max = Math.max(1, ...data.map(point => point.newMembers))
  const points = data.map((point, index) => [8 + index / Math.max(1, data.length - 1) * 304, 96 - point.newMembers / max * 80])
  const polyline = points.map(([x,y]) => `${x},${y}`).join(' ')
  if (!data.length) return <p className="py-6 text-sm text-muted-foreground">Não há histórico de entradas disponível.</p>
  const last = points[points.length - 1]!
  return <div className="min-w-0">
    <svg viewBox="0 0 320 112" className="lunar-chart" role="img" aria-label="Entradas de membros por dia nos últimos sete dias">
      <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--lumen-accent)" stopOpacity=".42"/><stop offset="1" stopColor="var(--lumen-accent)" stopOpacity=".01"/></linearGradient></defs>
      {[30,60,90].map(y=><line key={y} x1="8" x2="312" y1={y} y2={y} stroke="#ffffff0d"/>)}
      <polygon points={`${points[0]![0]},100 ${polyline} ${last[0]},100`} fill={`url(#${gradient})`}/>
      <polyline points={polyline} /><circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--lumen-accent)"/>
    </svg>
    <div className="flex justify-between gap-3 text-xs text-muted-foreground"><span>{data[0]?.date}</span><span>{data[data.length-1]?.date}</span></div>
    <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Ver dados do gráfico</summary><dl className="mt-2 space-y-1">{data.map((point,index)=><div key={index} className="flex justify-between"><dt>{point.date}</dt><dd>{number(point.newMembers)}</dd></div>)}</dl></details>
  </div>
}

export function LunarOverview({ guild }: { guild: Guild }) {
  const { data: stats, isLoading, isError, refetch } = useGuildStats(guild.id)
  const { stats: bot, loading: botLoading, error: botError } = useBotStats()
  const [brokenIcon,setBrokenIcon] = useState(false)
  const root = `/guild/${guild.id}`
  const metrics = [
    { icon: Users, label: 'Membros', value: stats?.totalMembers },
    { icon: Trophy, label: 'Sorteios ativos', value: stats?.activeGiveaways },
    { icon: Shield, label: 'Ações (7 dias)', value: stats?.moderationActions7d },
  ]
  const quick = [
    { icon: Users, label:'Membros', detail:'Gerenciar comunidade', to:root+'/members' },
    { icon: Shield, label:'Configurar AutoMod', detail:'Filtros e regras', to:root+'/automod' },
    { icon: Heart, label:'Gerenciar apoios', detail:'LivePix e benefícios', to:root+'/support' },
    { icon: Sparkles, label:'Boas-vindas', detail:'Mensagens automáticas', to:root+'/welcome' },
  ]
  const actions = Object.entries(stats?.actionsByType ?? {}).sort(([,a],[,b])=>b-a)
  const total = actions.reduce((sum,[,count])=>sum+count,0)
  const colors = ['#d9fa7c','#f1cd84','#86d3a6','#b4b7e8','#e99da3','#99a5ad']
  let offset = 0
  const stops = actions.map(([,count],i)=>{ const start = offset; offset += total > 0 ? count/total*100 : 0; return `${colors[i%colors.length]} ${start}% ${offset}%` })
  return <div className="lunar-dashboard">
    <header className="lunar-heading">
      <span className="lunar-kicker">Dashboard</span>
      <h1 className="lumen-page-title">Painel do Servidor</h1>
      <p>Gerencie e evolua o seu servidor com a Yue.</p>
    </header>
    <section className="lunar-panel lunar-hero" aria-label="Resumo do servidor">
      <div className="lunar-hero-identity">
        {guild.icon && !brokenIcon ? <img className="lunar-hero-icon" src={`https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`} alt="" onError={()=>setBrokenIcon(true)} /> : <div className="lunar-hero-icon" aria-hidden="true">{guild.name.charAt(0)}</div>}
        <div className="min-w-0"><h2>{guild.name}</h2><p className="mt-1 text-sm text-muted-foreground">Servidor do Discord</p><p className="mt-2 text-xs text-muted-foreground break-all">ID: {guild.id}</p></div>
      </div>
      <div className="lunar-metrics" aria-busy={isLoading}>
        {metrics.map(({icon:Icon,label,value})=><div className="lunar-metric" key={label}><Icon aria-hidden="true"/><strong>{number(value)}</strong><small>{label}</small></div>)}
      </div>
    </section>
    {isError && <div className="lunar-panel flex flex-wrap items-center justify-between gap-2" role="alert"><span>Não foi possível atualizar as estatísticas do servidor.</span><button className="text-accent underline" onClick={()=>void refetch()}>Tentar novamente</button></div>}
    <section aria-label="Ações rápidas">
      <div className="mb-2 flex items-center justify-between gap-3"><h2 className="lunar-section-title">Ações rápidas</h2><a href="#modulos" className="text-xs text-accent">Todos os módulos</a></div>
      <div className="lunar-quick">{quick.map(({icon:Icon,label,detail,to})=><Link className="lunar-quick-link" key={to} to={to}><Icon aria-hidden="true"/><span className="min-w-0 flex-1"><strong>{label}</strong><small>{detail}</small></span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true"/></Link>)}</div>
    </section>
    <div className="lunar-dashboard-row">
      <section className="lunar-panel" aria-label="Visão geral do servidor">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="lunar-section-title"><BarChart3/>Visão geral do servidor</h2><Link to={root+'/overview'} className="text-xs text-accent">Ver estatísticas <ArrowUpRight className="inline h-3 w-3"/></Link></div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[minmax(100px,.55fr)_minmax(0,1fr)] items-center">
          <dl className="space-y-3"><div><dt className="text-xs text-muted-foreground">Membros</dt><dd className="text-2xl font-semibold tabular-nums">{number(stats?.totalMembers)}</dd></div><div><dt className="text-xs text-muted-foreground">Novos membros (7 dias)</dt><dd className="text-xl font-semibold text-accent">{stats?.chartData?.length ? number(stats.chartData.reduce((sum,p)=>sum+p.newMembers,0)) : '—'}</dd></div></dl>
          {isLoading ? <p className="text-sm text-muted-foreground">Carregando histórico…</p> : isError && !stats ? <p className="text-sm text-muted-foreground">Histórico indisponível.</p> : <MemberChart data={stats?.chartData ?? []}/>}
        </div>
      </section>
      <section className="lunar-panel" aria-label="Moderação">
        <h2 className="lunar-section-title"><Shield/>Moderação</h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="flex shrink-0 flex-col items-center gap-1"><div className="lunar-donut" style={total>0 ? {background:`conic-gradient(${stops.join(',')})`} : undefined}><strong>{number(stats?.moderationActions7d)}</strong></div><span className="text-xs text-muted-foreground">Ações (7 dias)</span></div>
          <div className="lunar-action-list min-w-0 flex-1">{actions.length ? actions.map(([action,count],i)=><div className="lunar-action-row" key={action}><span className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{background:colors[i%colors.length]}} aria-hidden="true"/>{get_modlog_action_label(action)}</span><strong>{number(count)}</strong></div>) : <p className="text-sm text-muted-foreground">Sem distribuição disponível.</p>}</div>
        </div>
      </section>
    </div>
    <div className="lunar-dashboard-row">
      <section className="lunar-panel" aria-label="Atividade recente">
        <div className="flex items-center justify-between gap-2"><h2 className="lunar-section-title"><Activity/>Atividade recente</h2><Link to={root+'/modlogs'} className="text-xs text-accent">Ver histórico</Link></div>
        <div className="mt-3 lunar-action-list">{stats?.recentActions?.length ? stats.recentActions.slice(0,5).map(action=><div key={action.id} className="lunar-action-row"><CircleAlert className="h-4 w-4 shrink-0 text-accent" aria-hidden="true"/><span className="flex-1">{get_modlog_action_label(action.action)} · {action.userName ? '@'+action.userName : '#'+action.userId.slice(-5)}{action.reason && <small className="block text-muted-foreground">{action.reason}</small>}</span><time dateTime={action.createdAt}>{new Date(action.createdAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}</time></div>) : <p className="py-4 text-sm text-muted-foreground">{isLoading ? 'Carregando histórico…' : isError && !stats ? 'Histórico indisponível.' : 'Nenhuma ação recente disponível.'}</p>}</div>
      </section>
      <section className="lunar-panel" aria-label="Estatísticas globais do bot">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="lunar-section-title"><Bot/>Yue Bot</h2><span className="text-xs text-muted-foreground">{botLoading ? 'Carregando' : botError ? 'API indisponível' : 'Estatísticas globais'}</span></div>
        <dl className="mt-3"><div className="lunar-action-row"><dt className="flex items-center gap-2"><Server className="h-4 w-4 text-accent"/>Servidores</dt><dd>{number(bot?.servers)}</dd></div><div className="lunar-action-row"><dt className="flex items-center gap-2"><Users className="h-4 w-4 text-accent"/>Usuários</dt><dd>{number(bot?.users)}</dd></div><div className="lunar-action-row"><dt className="flex items-center gap-2"><Crown className="h-4 w-4 text-accent"/>Versão</dt><dd>{bot?.version ?? '—'}</dd></div>{bot?.uptime && <div className="lunar-action-row"><dt>Tempo em execução</dt><dd>{bot.uptime}</dd></div>}</dl>
        <Link to={root+'/settings'} className="mt-3 inline-flex items-center gap-2 text-xs text-accent"><Settings className="h-4 w-4"/>Configurações do servidor</Link>
      </section>
    </div>
  </div>
}
