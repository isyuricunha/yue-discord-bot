import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Shield, Trophy, Settings, Crown } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { Guild } from '../../hooks/useGuilds'

interface GuildCardProps { guild: Guild; className?: string }

export function GuildCard({guild,className=''}:GuildCardProps) {
  const [failedIcon,setFailedIcon]=useState<string|null>(null)
  const icon=guild.icon && failedIcon!==guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png` : null
  const root=`/guild/${guild.id}`
  return <article className={cn('lunar-server-card',className)}>
    <Link to={root} className="lunar-server-card-main" aria-label={`Abrir configurações do servidor ${guild.name}`}>
      {icon ? <img src={icon} alt="" loading="lazy" className="lunar-server-avatar" onError={()=>setFailedIcon(guild.icon)}/> : <span className="lunar-server-avatar" aria-hidden="true">{guild.name.charAt(0)}</span>}
      <span className="min-w-0 flex-1"><strong className="block truncate">{guild.name}</strong><span className="mt-1 block text-xs text-muted-foreground">{guild.owner ? 'Proprietário do servidor' : 'Gerenciar servidor'}</span></span>
      {guild.owner && <Crown aria-hidden="true" className="h-4 w-4 shrink-0 text-accent"/>}
      <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground"/>
    </Link>
    <nav className="lunar-server-shortcuts" aria-label={`Atalhos de ${guild.name}`}>
      {[{to:'/automod',label:'AutoMod',Icon:Shield},{to:'/giveaways',label:'Sorteios',Icon:Trophy},{to:'/settings',label:'Configurações',Icon:Settings}].map(({to,label,Icon})=><Link key={to} to={root+to} aria-label={`Abrir ${label}`}><Icon className="h-4 w-4" aria-hidden="true"/><span>{label}</span></Link>)}
    </nav>
  </article>
}
