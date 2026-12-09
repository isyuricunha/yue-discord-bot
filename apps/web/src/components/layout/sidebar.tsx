import * as React from 'react'
import { createPortal } from 'react-dom'
import { NavLink, Link, useLocation, useParams } from 'react-router-dom'
import {
  LayoutDashboard,
  Crown,
  Award,
  Image as ImageIcon,
  BarChart3,
  Coins,
  Swords,
  Shield,
  ShieldAlert,
  FileText,
  ClipboardList,
  TerminalSquare,
  Wand2,
  LifeBuoy,
  Lightbulb,
  MessageCircle,
  MousePointerClick,
  Star,
  Users,
  Trophy,
  UserPlus,
  Settings,
  ExternalLink,
  Music,
  Command,
  ScanEye,
  Hexagon,
  Heart,
  TrendingUp,
  Gift,
  Radio,
  X,
  ChevronDown,
  MoonStar,
} from 'lucide-react'

import { useAuthStore } from '../../store/auth'
import { useGuildSummary } from '../../pages/guild/hooks/useGuildSummary'

type nav_item = {
  to: string
  label: string
  icon: React.ReactNode
}

type nav_section = {
  title: string
  items: nav_item[]
}

function sort_by_label_ptbr(items: nav_item[]) {
  return items.slice().sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' }))
}

type sidebar_props = {
  persistent?: boolean
  mobileOpen?: boolean
  onMobileClose?: () => void
}
export function Sidebar({ persistent = false, mobileOpen = false, onMobileClose }: sidebar_props) {
  const params = useParams()
  const location = useLocation()
  const guildId = params.guildId ?? location.pathname.match(/^\/guild\/([^/]+)/)?.[1]
  const { user } = useAuthStore()

  const base_items: nav_item[] = [
    {
      to: '/',
      label: 'Painel',
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      to: '/coinflip',
      label: 'Cara ou Coroa',
      icon: <Swords className="h-4 w-4" />,
    },
    {
      to: '/economy',
      label: 'Economia',
      icon: <Coins className="h-4 w-4" />,
    },
    {
      to: '/badges',
      label: 'Badges',
      icon: <Award className="h-4 w-4" />,
    },
    {
      to: '/fanarts',
      label: 'Fan arts',
      icon: <ImageIcon className="h-4 w-4" />,
    },
  ]

  if (user?.isOwner) {
    base_items.push({
      to: '/owner',
      label: 'Admin',
      icon: <Crown className="h-4 w-4" />,
    })
  }

  const base: nav_item[] = sort_by_label_ptbr(base_items)

  const guild_sections: nav_section[] = guildId
    ? [
      {
        title: 'Primeiros passos',
        items: [
          { to: `/guild/${guildId}`, label: 'Painel', icon: <LayoutDashboard className="h-4 w-4" /> },
          { to: `/guild/${guildId}/setup`, label: 'Setup', icon: <Wand2 className="h-4 w-4" /> },
          { to: `/guild/${guildId}/overview`, label: 'Visão geral', icon: <BarChart3 className="h-4 w-4" /> },
          { to: `/guild/${guildId}/commands`, label: 'Comandos', icon: <TerminalSquare className="h-4 w-4" /> },
          { to: `/guild/${guildId}/assistant`, label: 'Ella', icon: <MessageCircle className="h-4 w-4" /> },
        ],
      },
      {
        title: 'Moderação & logs',
        items: [
          { to: `/guild/${guildId}/moderation`, label: 'Moderação', icon: <Shield className="h-4 w-4" /> },
          { to: `/guild/${guildId}/antiraid`, label: 'Anti-Raide', icon: <ShieldAlert className="h-4 w-4" /> },
          { to: `/guild/${guildId}/honeypot`, label: 'Canal Armadilha', icon: <Hexagon className="h-4 w-4" /> },
          { to: `/guild/${guildId}/automod`, label: 'AutoMod', icon: <ScanEye className="h-4 w-4" /> },
          { to: `/guild/${guildId}/modlogs`, label: 'Logs', icon: <FileText className="h-4 w-4" /> },
          { to: `/guild/${guildId}/audit`, label: 'Audit', icon: <ClipboardList className="h-4 w-4" /> },
        ],
      },
      {
        title: 'Automações',
        items: [
          { to: `/guild/${guildId}/autorole`, label: 'Autorole', icon: <UserPlus className="h-4 w-4" /> },
          { to: `/guild/${guildId}/welcome`, label: 'Boas-vindas', icon: <Heart className="h-4 w-4" /> },
        ],
      },
      {
        title: 'Engajamento',
        items: [
          { to: `/guild/${guildId}/music`, label: 'Música', icon: <Music className="h-4 w-4" /> },
          { to: `/guild/${guildId}/custom-commands`, label: 'Custom Commands', icon: <Command className="h-4 w-4" /> },
          { to: `/guild/${guildId}/keyword-triggers`, label: 'Gatilhos', icon: <Radio className="h-4 w-4" /> },
          { to: `/guild/${guildId}/xp`, label: 'XP', icon: <TrendingUp className="h-4 w-4" /> },
          { to: `/guild/${guildId}/reaction-roles`, label: 'Reaction Roles', icon: <MousePointerClick className="h-4 w-4" /> },
          { to: `/guild/${guildId}/starboard`, label: 'Starboard', icon: <Star className="h-4 w-4" /> },
          { to: `/guild/${guildId}/suggestions`, label: 'Sugestões', icon: <Lightbulb className="h-4 w-4" /> },
          { to: `/guild/${guildId}/free-games`, label: 'Jogos Grátis', icon: <Gift className="h-4 w-4" /> },
        ],
      },
      {
        title: 'Suporte',
        items: [
          { to: `/guild/${guildId}/support`, label: 'Apoios', icon: <Heart className="h-4 w-4" /> },
          { to: `/guild/${guildId}/tickets`, label: 'Tickets', icon: <LifeBuoy className="h-4 w-4" /> },
        ],
      },
      {
        title: 'Admin',
        items: [
          { to: `/guild/${guildId}/members`, label: 'Membros', icon: <Users className="h-4 w-4" /> },
          { to: `/guild/${guildId}/giveaways`, label: 'Sorteios', icon: <Trophy className="h-4 w-4" /> },
          { to: `/guild/${guildId}/settings`, label: 'Configurações', icon: <Settings className="h-4 w-4" /> },
        ],
      },
    ]
    : []

  const [filter, setFilter] = React.useState('')
  const closeRef = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    if (mobileOpen) closeRef.current?.focus()
    else setFilter('')
  }, [mobileOpen])
  if (!mobileOpen && !persistent) return null

  const allSections = [{ title: 'Seu espaço', items: base }, ...guild_sections]
  const primaryLabels = guildId ? ['Painel', 'Membros', 'AutoMod', 'Apoios', 'Boas-vindas', 'Configurações'] : ['Painel', 'Economia', 'Cara ou Coroa', 'Badges', 'Fan arts', 'Admin']
  const pool = guildId ? guild_sections.flatMap(section => section.items) : base
  const primary = primaryLabels.flatMap(label => pool.find(item => item.label === label) ?? [])
  const remaining = allSections.map(section => ({...section, items: section.items.filter(item => !primary.some(p => p.to === item.to))})).filter(section => section.items.length)
  const rail = persistent && <aside className="lunar-sidebar" inert={mobileOpen}>
    <nav aria-label="Menu principal" className="lunar-sidebar-nav">
      {guildId ? <SidebarGuild guildId={guildId} /> : <Link to="/" className="lunar-server-selector"><MoonStar aria-hidden="true" /><span>Seus servidores</span><ChevronDown aria-hidden="true" /></Link>}
      <div className="lunar-primary-nav">
        {primary.map(item => <NavLink key={item.to} to={item.to} end className="lunar-nav-link">{item.icon}<span>{item.label}</span></NavLink>)}
      </div>
      {remaining.map(section => <details key={section.title} className="lunar-nav-group" open={section.items.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/')) || undefined}>
        <summary>{section.title}</summary>
        {section.items.map(item => <NavLink key={item.to} to={item.to} end className="lunar-nav-link">{item.icon}<span>{item.label}</span></NavLink>)}
      </details>)}
      <a href="/extras" target="_blank" rel="noopener noreferrer" className="lunar-nav-link"><ExternalLink className="h-4 w-4" />Extras</a>
    </nav>
    <div className="lunar-sidebar-art" aria-hidden="true" />
  </aside>
  if (!mobileOpen) return rail

  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
  const query = normalize(filter.trim())
  const sections = [{ title: 'Seu espaço', items: base }, ...guild_sections]
    .map(section => ({ ...section, items: section.items.filter(item => !query || normalize(item.label + ' ' + section.title).includes(query)) }))
    .filter(section => section.items.length > 0)
  const showExtras = !query || 'extras'.includes(query)
  return (
    <>{rail}{createPortal(<nav id="sidebar" className="lumen-atlas" aria-label="Atlas de módulos">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-mono uppercase tracking-widest text-accent">Yue / Atlas</p>
            <h2 className="lumen-page-title">Para onde vamos?</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onMobileClose} className="grid h-11 w-11 place-items-center rounded-full border border-border" aria-label="Fechar menu de navegação"><X className="h-5 w-5" /></button>
        </div>
        <div className="lumen-atlas-search">
          <input aria-label="Filtrar módulos" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Encontre um módulo…" />
          <span className="text-xs text-muted-foreground" aria-live="polite">{sections.reduce((total, section) => total + section.items.length, 0) + Number(showExtras)} módulos</span>
        </div>
        {sections.length === 0 && !showExtras && <p role="status" className="py-8 text-muted-foreground">Nenhum módulo encontrado.</p>}
        <div className="lumen-atlas-grid">
          {sections.map((section) => (
            <section key={section.title} className="lumen-atlas-section">
              <h3 className="mb-3 px-2 text-xs font-mono uppercase tracking-widest text-muted-foreground">{section.title}</h3>
              {section.items.map((item) => (
                <NavLink key={item.to} to={item.to} end className="lumen-atlas-link" onClick={onMobileClose}>
                  {item.icon}<span>{item.label}</span>
                </NavLink>
              ))}
              {section.title === 'Seu espaço' && showExtras && <a href="/extras" target="_blank" rel="noopener noreferrer" className="lumen-atlas-link" aria-label="Open Extras in a new tab"><ExternalLink className="h-4 w-4" />Extras</a>}
            </section>
          ))}
          {showExtras && !sections.some(section => section.title === 'Seu espaço') && <section className="lumen-atlas-section"><a href="/extras" target="_blank" rel="noopener noreferrer" className="lumen-atlas-link" aria-label="Open Extras in a new tab"><ExternalLink className="h-4 w-4" />Extras</a></section>}
        </div>
      </div>
    </nav>, document.body)}</>
  )
}


function SidebarGuild({ guildId }: { guildId: string }) {
  const { guild } = useGuildSummary(guildId)
  const [failedIcon, setFailedIcon] = React.useState<string | null>(null)
  return <Link to="/" className="lunar-server-selector" aria-label="Trocar servidor">
    {guild?.icon && failedIcon !== guild.icon ? <img onError={() => setFailedIcon(guild.icon)} src={`https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`} alt="" /> : <span className="lunar-server-initial">{guild?.name?.charAt(0) ?? 'Y'}</span>}
    <span className="min-w-0 flex-1"><strong className="block truncate">{guild?.name ?? 'Servidor'}</strong><small>Trocar servidor</small></span>
    <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
  </Link>
}
