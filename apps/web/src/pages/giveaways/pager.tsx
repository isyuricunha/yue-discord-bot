import { useState } from 'react'
import { Button } from '../../components/ui'

// Scope cursor history to its guild/giveaway, including direct router navigation.
export function useGiveawayPager(scope: string) {
  const [saved, setSaved] = useState({ scope, pages: [] as string[] })
  const pages = saved.scope === scope ? saved.pages : []
  const cursor = pages[pages.length - 1]
  const previous = () => setSaved({ scope, pages: pages.slice(0, -1) })
  const next = (value: string) => setSaved({ scope, pages: [...pages, value] })
  return { cursor, index: pages.length, previous, next }
}

export function GiveawayPageControls({ label, pager, nextCursor }: {
  label: string
  pager: ReturnType<typeof useGiveawayPager>
  nextCursor?: string | null
}) {
  if (!pager.index && !nextCursor) return null
  return <nav aria-label={`Paginação de ${label}`} className="mt-4 flex flex-wrap items-center gap-2">
    <Button type="button" size="sm" variant="outline" onClick={pager.previous} disabled={!pager.index}>
      Anterior
    </Button>
    <span className="text-sm" aria-live="polite">Página {pager.index + 1}</span>
    <Button type="button" size="sm" variant="outline" onClick={() => nextCursor && pager.next(nextCursor)} disabled={!nextCursor}>
      Próxima
    </Button>
  </nav>
}
