/**
 * Componente AppShell que envolve toda a aplicação
 *
 * @returns {JSX.Element} Estrutura principal da aplicação
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { matchPath, Outlet, useLocation } from 'react-router-dom'

import { ToastViewport } from '../ui'
import { AmbientLight } from '../ui/AmbientLight'
import { Seo } from '../seo/seo'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'
import { useKeyboardShortcuts } from '../../hooks/use_keyboard'
import { RouteLoading } from './route_loading'
import { getPanelAssistantGuildId, PanelAssistantProvider } from '../panel-ai/PanelAssistantProvider'
import { useCommandPaletteStore } from '../../store/command_palette'

const CommandPalette = lazy(() =>
  import('../command_palette').then(({ CommandPalette }) => ({ default: CommandPalette })),
)
const PanelAssistantDrawer = lazy(() =>
  import('../panel-ai/PanelAssistantDrawer').then(({ PanelAssistantDrawer }) => ({ default: PanelAssistantDrawer })),
)

export function AppShell() {
  const location = useLocation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [ellaDrawerOpen, setEllaDrawerOpen] = useState(false)
  const commandPaletteOpen = useCommandPaletteStore((state) => state.isOpen)
  const ellaTriggerRef = useRef<HTMLButtonElement>(null)
  const mobileNavTriggerRef = useRef<HTMLButtonElement>(null)

  useKeyboardShortcuts(!mobileNavOpen)

  const wasNavOpen = useRef(false)
  useEffect(() => {
    if (wasNavOpen.current && !mobileNavOpen) mobileNavTriggerRef.current?.focus()
    wasNavOpen.current = mobileNavOpen
  }, [mobileNavOpen])

  // Closes the navigation atlas on Escape and returns focus to its trigger.
  useEffect(() => {
    if (!mobileNavOpen) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      setMobileNavOpen(false)
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileNavOpen])

  // Prevents the page behind the drawer from scrolling on touch devices.
  useEffect(() => {
    if (!mobileNavOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [mobileNavOpen])

  const content_key = useMemo(() => location.pathname, [location.pathname])
  const workspaceScroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (workspaceScroll.current) workspaceScroll.current.scrollTop = 0
  }, [content_key])
  const activeGuildId = getPanelAssistantGuildId(location.pathname)
  const isAssistantPage = matchPath({ path: '/guild/:guildId/assistant', end: true }, location.pathname) !== null
  const drawerRouteIsVisible = Boolean(activeGuildId) && !isAssistantPage
  const visibleEllaDrawer = ellaDrawerOpen && drawerRouteIsVisible

  useEffect(() => {
    if (!drawerRouteIsVisible) setEllaDrawerOpen(false)
  }, [drawerRouteIsVisible])

  return (
    <PanelAssistantProvider>
      <div data-theme="luminous" className="lunar-shell flex h-dvh flex-col overflow-hidden bg-canvas text-foreground">
        <Seo />

        <div inert={mobileNavOpen}>
          <Topbar
                ellaDrawerOpen={visibleEllaDrawer}
                onToggleEllaDrawer={() => setEllaDrawerOpen((open) => !open)}
                ellaTriggerRef={ellaTriggerRef}
                onOpenMobileNav={() => {
                  setEllaDrawerOpen(false)
                  setMobileNavOpen(true)
                }}
                mobileNavOpen={mobileNavOpen}
                mobileNavTriggerRef={mobileNavTriggerRef}
              />
        </div>
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
            <AmbientLight />
          </div>

          <div className="relative z-10 flex h-full min-w-0 flex-1">
            <Sidebar persistent mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
            <div className="flex min-w-0 flex-1 flex-col" inert={mobileNavOpen}>
              <div ref={workspaceScroll} className="scrollbar-yue min-h-0 flex-1 overflow-y-auto">
              <main id="main-content" className="lumen-main lumen-rise" key={content_key} tabIndex={-1}>
                <Suspense fallback={<RouteLoading />}>
                  <Outlet />
                </Suspense>
              </main>
              </div>
            </div>
          </div>
        </div>

        {visibleEllaDrawer && (
          <Suspense fallback={null}>
            <PanelAssistantDrawer
              open
              onClose={() => setEllaDrawerOpen(false)}
              triggerRef={ellaTriggerRef}
            />
          </Suspense>
        )}

        <ToastViewport />
        {commandPaletteOpen && (
          <Suspense fallback={null}>
            <CommandPalette />
          </Suspense>
        )}
      </div>
    </PanelAssistantProvider>
  )
}
