import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { cn } from '../lib/cn'

type nav_item = {
  to: string
  label: string
  description: string
  icon?: string
}

const items: nav_item[] = [
  {
    to: '/extras',
    label: 'Início',
    description: 'Visão geral do conteúdo disponível.',
    icon: '🏠',
  },
  {
    to: '/extras/sobre',
    label: 'Sobre a Yue',
    description: 'FAQ e como começar.',
    icon: '❓',
  },
  {
    to: '/extras/moderacao',
    label: 'Moderação',
    description: 'Guia de comandos e do módulo.',
    icon: '🛡️',
  },
  {
    to: '/docs/comandos',
    label: 'Comandos',
    description: 'Documentação completa, gerada direto do bot.',
    icon: '⚡',
  },
  {
    to: '/extras/placeholders',
    label: 'Placeholders',
    description: 'Variáveis suportadas em mensagens.',
    icon: '📝',
  },
  {
    to: '/extras/apelo-de-ban',
    label: 'Apelo de ban',
    description: 'Regras e como proceder.',
    icon: '📜',
  },
]

function nav_link_class({ isActive }: { isActive: boolean }) {
  return cn(
    'block border-b border-border/70 px-3 py-3 transition-colors',
    'hover:border-accent/50 hover:bg-surface/50',
    isActive ? 'border-accent text-foreground' : 'text-muted-foreground'
  )
}

function Breadcrumb() {
  const location = useLocation()
  const pathSegments = location.pathname.split('/').filter(Boolean)

  // Build breadcrumb items
  const breadcrumbs = [{ label: 'Extras', path: '/extras' }]

  if (pathSegments.length > 1) {
    const currentPage = items.find(item => item.to === location.pathname)
    if (currentPage) {
      breadcrumbs.push({ label: currentPage.label, path: currentPage.to })
    }
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm">
      {breadcrumbs.map((crumb, index) => (
        <span key={crumb.path} className="flex items-center gap-2">
          {index > 0 && <span className="text-muted-foreground">/</span>}
          {index < breadcrumbs.length - 1 ? (
            <NavLink
              to={crumb.path}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {crumb.label}
            </NavLink>
          ) : (
            <span className="text-foreground font-medium">{crumb.label}</span>
          )}
        </span>
      ))}
    </nav>
  )
}

export default function ExtrasPage() {
  return (
    <div className="lumen-workspace lumen-reading mx-auto w-full max-w-6xl space-y-6">
      <div>
        <Breadcrumb />
        <div className="mt-1 text-sm text-muted-foreground">Guias, FAQs e informações úteis sobre a Yue.</div>
      </div>

      <div className="space-y-6">
          <nav className="lumen-extras-tabs" aria-label="Tópicos extras">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} className={nav_link_class} end={item.to === '/extras'}>
                <div className="flex items-center gap-3">
                  {item.icon && <span className="text-lg">{item.icon}</span>}
                  <div>
                    <div className="text-sm font-medium text-foreground">{item.label}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{item.description}</div>
                  </div>
                </div>
              </NavLink>
            ))}
          </nav>

        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
