/**
 * Topbar com breadcrumbs e ações principais
 *
 * @param {Object} props - Props do componente
 * @returns {JSX.Element} Topbar renderizado
 */
import { useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams, Link, matchPath } from 'react-router-dom'
import { LogOut, ExternalLink, ChevronRight, Home, LayoutDashboard, Menu, Search, Sparkles, User, MoonStar } from 'lucide-react'

import { useAuthStore } from '../../store/auth'
import { useCommandPaletteStore } from '../../store/command_palette'
import { cn } from '../../lib/cn'
import { getDiscordAvatarUrl } from '../../lib/discord'
import { Button } from '../ui'
import { getPanelAssistantGuildId } from '../panel-ai/PanelAssistantProvider'

type topbar_props = {
  ellaDrawerOpen: boolean
  onToggleEllaDrawer: () => void
  ellaTriggerRef: React.RefObject<HTMLButtonElement | null>
  onOpenMobileNav: () => void
  mobileNavOpen: boolean
  mobileNavTriggerRef: React.RefObject<HTMLButtonElement | null>
}

type breadcrumb_item = {
  label: string
  to?: string
  icon?: React.ReactNode
}

function useBreadcrumbs(guildId: string | undefined, location: { pathname: string }) {
  return useMemo(() => {
    const path = location.pathname
    const crumbs: breadcrumb_item[] = [{ label: 'Painel', to: '/', icon: <Home className="h-3.5 w-3.5" /> }]

    if (guildId) {
      crumbs.push({
        label: 'Servidor',
        to: `/guild/${guildId}`,
        icon: <LayoutDashboard className="h-3.5 w-3.5" />,
      })
    }

    const segments: Record<string, { label: string; parent?: string }> = {
      overview: { label: 'Visão geral' },
      automod: { label: 'AutoMod' },
      antiraid: { label: 'Anti-Raid' },
      honeypot: { label: 'Canal Armadilha' },
      modlogs: { label: 'Logs' },
      moderation: { label: 'Moderação' },
      members: { label: 'Membros' },
      giveaways: { label: 'Sorteios' },
      settings: { label: 'Configurações' },
      welcome: { label: 'Boas-vindas' },
      xp: { label: 'XP' },
      autorole: { label: 'Autorole' },
      tickets: { label: 'Tickets' },
      suggestions: { label: 'Sugestões' },
      'reaction-roles': { label: 'Reaction Roles' },
      starboard: { label: 'Starboard' },
      audit: { label: 'Audit' },
      commands: { label: 'Comandos' },
      setup: { label: 'Setup' },
      'custom-commands': { label: 'Custom Commands' },
      'keyword-triggers': { label: 'Gatilhos' },
      music: { label: 'Música' },
      support: { label: 'Apoios' },
      assistant: { label: 'Ella' },
      'free-games': { label: 'Jogos grátis' },
    }

    // Build regex pattern to match path segments exactly
    // Matches /segment or /guild/{guildId}/segment
    const pathParts = path.split('/').filter(Boolean)

    for (const [key, value] of Object.entries(segments)) {
      const keyParts = key.split('/')
      // Check if path contains this segment at the correct position
      const segmentIndex = pathParts.findIndex((part, idx) => {
        // For guild routes: guild/{guildId}/{segment}
        // For base routes: {segment}
        if (guildId && idx === 0 && part === 'guild') {
          return keyParts.every((kp, ki) => pathParts[idx + 1 + ki] === kp)
        }
        return keyParts.every((kp, ki) => pathParts[idx + ki] === kp)
      })

      if (segmentIndex !== -1) {
        const basePath = guildId ? `/guild/${guildId}/${key}` : `/${key}`
        crumbs.push({ label: value.label, to: basePath })
      }
    }

    return crumbs
  }, [guildId, location.pathname])
}

export function Topbar({
  ellaDrawerOpen,
  onToggleEllaDrawer,
  ellaTriggerRef,
  onOpenMobileNav,
  mobileNavOpen,
  mobileNavTriggerRef,
}: topbar_props) {
  const location = useLocation()
  const navigate = useNavigate()
  const params = useParams()
  const guildId = params.guildId ?? location.pathname.match(/^\/guild\/([^/]+)/)?.[1]
  const { user, logout } = useAuthStore()
  const { open } = useCommandPaletteStore()
  const breadcrumbs = useBreadcrumbs(guildId, location)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const extrasButtonRef = useRef<HTMLButtonElement>(null)
  const logoutButtonRef = useRef<HTMLButtonElement>(null)
  const activeGuildId = getPanelAssistantGuildId(location.pathname)
  const isAssistantPage = matchPath({ path: '/guild/:guildId/assistant', end: true }, location.pathname) !== null
  const canOpenElla = Boolean(activeGuildId) && !isAssistantPage

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const handleExtras = () => {
    window.open('/extras', '_blank', 'noopener,noreferrer')
  }

  const handleDocs = () => {
    window.open('/docs', '_blank', 'noopener,noreferrer')
  }

  const handleButtonKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    action: () => void
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      action()
    }
  }

  return (
    <header className="relative z-20 lumen-topbar lunar-topbar">
      <div className="flex min-h-16 items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="lunar-brand" aria-label="Yue Bot — início"><MoonStar aria-hidden="true" /><span>Yue Bot</span></Link>
        {/* Left: mobile nav trigger + Breadcrumbs */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            ref={mobileNavTriggerRef}
            onClick={onOpenMobileNav}
            className={cn(
              'inline-flex h-11 w-11 lg:w-auto lg:px-3 gap-2 shrink-0 items-center justify-center rounded-button border border-border/80 bg-surface-raised text-muted-foreground',
              'hover:bg-surface-hover hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35'
            )}
            aria-label="Abrir menu de navegação"
            aria-controls="sidebar"
            aria-expanded={mobileNavOpen}
          >
            <Menu className="h-5 w-5" /><span className="hidden lg:inline">Módulos</span>
          </button>
          <nav aria-label="Breadcrumb navigation" className="flex min-w-0 flex-nowrap items-center gap-1 overflow-hidden font-mono text-xs text-muted-foreground">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1
              return (
                <div key={crumb.label} className={cn('flex min-w-0 items-center gap-1', !isLast && 'hidden sm:flex')}>
                  {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0" />}
                  {crumb.to && !isLast ? (
                    <Link
                      to={crumb.to}
                      className="flex min-w-0 items-center gap-1 transition-colors hover:text-accent"
                    >
                      {crumb.icon}
                      <span className="hidden truncate sm:inline">{crumb.label}</span>
                    </Link>
                  ) : (
                    <span className={cn('flex min-w-0 items-center gap-1', isLast && 'truncate font-medium text-foreground')}>
                      {crumb.icon}
                      <span className="truncate">{crumb.label}</span>
                    </span>
                  )}
                </div>
              )
            })}
          </nav>
        </div>

        {/* Right: Actions + User */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {canOpenElla && (
              <Button
                ref={ellaTriggerRef}
                variant={ellaDrawerOpen ? 'solid' : 'outline'}
                size="sm"
                onClick={onToggleEllaDrawer}
                className="h-11 lg:h-9 min-w-11 lg:min-w-0 gap-1.5 px-2.5 sm:px-3"
                aria-label={ellaDrawerOpen ? 'Fechar Ella' : 'Abrir Ella'}
                aria-controls="ella-drawer"
                aria-expanded={ellaDrawerOpen}
              >
                <Sparkles className="h-4 w-4" />
                <span className="hidden text-sm sm:inline">Ella</span>
              </Button>
            )}
            <Button
              ref={searchButtonRef}
              variant="outline"
              size="sm"
              onClick={open}
              onKeyDown={(e) => handleButtonKeyDown(e, open)}
              className="h-11 lg:h-9 min-w-11 lg:min-w-0 gap-1.5 px-2.5 sm:px-3"
              aria-label="Open command palette"
              aria-keyshortcuts="Ctrl+K"
            >
              <Search className="h-4 w-4" />
              <span className="hidden lg:inline text-sm">Buscar no painel…</span>
              <kbd className="hidden rounded bg-surface-raised px-1 py-0.5 text-[11px] font-mono lg:inline">
                {typeof navigator !== 'undefined' && !navigator.platform.toLowerCase().includes('mac') ? 'Ctrl+K' : '⌘K'}
              </kbd>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDocs}
              onKeyDown={(e) => handleButtonKeyDown(e, handleDocs)}
              className="hidden sm:inline-flex h-11 lg:h-9 min-w-11 lg:min-w-0 gap-1.5 px-2.5 sm:px-3"
              aria-label="Open documentation in new tab"
            >
              <span className="hidden lg:inline text-sm">Docs</span>
            </Button>

            <Button
              ref={extrasButtonRef}
              variant="outline"
              size="sm"
              onClick={handleExtras}
              onKeyDown={(e) => handleButtonKeyDown(e, handleExtras)}
              className="hidden sm:inline-flex h-11 lg:h-9 min-w-11 lg:min-w-0 gap-1.5 px-2.5 sm:px-3"
              aria-label="Open Extras panel in new tab"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden lg:inline text-sm">Extras</span>
            </Button>
          </div>

          {/* Divider */}
          <div className="hidden h-6 w-px bg-border/60 sm:block" />

          {/* User info */}
          <div className="hidden text-right sm:block">
            <div className="text-sm font-medium leading-tight" aria-label={`Logged in as ${user?.username}`}>
              {user?.username}
            </div>
            <div className="text-xs text-muted-foreground">#{user?.discriminator}</div>
          </div>

          {/* Avatar */}
          <div
            className={cn(
              'grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-border/80 bg-surface/60',
              'shadow-innerBorder'
            )}
            aria-label="User avatar"
          >
            {user?.userId && user?.avatar ? (
              <img
                src={getDiscordAvatarUrl(user.userId, user.avatar) ?? undefined}
                alt={`Avatar de ${user.username}`}
                className="h-full w-full object-cover"
                onError={(e) => {
                  const target = e.currentTarget
                  target.style.display = 'none'
                }}
              />
            ) : (
              <User className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            )}
          </div>

          {/* Logout */}
          <Button
            ref={logoutButtonRef}
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            onKeyDown={(e) => handleButtonKeyDown(e, handleLogout)}
            className="h-11 w-11 lg:h-9 lg:w-9 px-0 sm:w-auto sm:px-2.5"
            aria-label="Logout"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline ml-1.5 text-sm">Sair</span>
          </Button>
        </div>
      </div>
    </header>
  )
}
