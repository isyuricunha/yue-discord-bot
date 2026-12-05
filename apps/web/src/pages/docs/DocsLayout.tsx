import * as React from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { cn } from '../../lib/cn'

const links = [
  { to: '/docs', label: 'Visão geral', end: true },
  { to: '/docs/comandos', label: 'Comandos' },
  { to: '/docs/guias', label: 'Guias' },
]

function DocsLayout() {
  return (
    <div className="lumen-workspace lumen-reading mx-auto max-w-6xl">
      <div className="lunar-reading-hero mb-6">
        <h1 className="lumen-page-title">Documentação da Yue</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tudo sobre a Yue: comandos com exemplos, guias de cada sistema e como usar o painel.
        </p>
      </div>

      <div className="flex flex-col gap-6">
        <div>
          <nav
            className="lumen-public-tabs"
            aria-label="Seções da documentação"
          >
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'flex h-11 items-center whitespace-nowrap rounded-full px-4 py-2 text-sm transition-colors',
                    isActive
                      ? 'bg-accent/10 font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-surface/60 hover:text-foreground',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="min-w-0 flex-1 space-y-6">
          <React.Suspense fallback={<div role="status" className="lunar-loading-inline">Carregando documentação…</div>}>
            <Outlet />
          </React.Suspense>
        </div>
      </div>
    </div>
  )
}

export default DocsLayout
