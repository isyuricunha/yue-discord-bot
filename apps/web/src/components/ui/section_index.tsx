import { ArrowDownRight } from 'lucide-react'

export type SectionDestination = { id: string; label: string }
export function SectionIndex({ sections }: { sections: readonly SectionDestination[] }) {
  return (
    <nav className="lumen-section-index" aria-label="Seções desta página">
      <span className="lumen-section-caption">Nesta página</span>
      <div className="lumen-section-links">
        {sections.map(({ id, label }) => (
          <button key={id} type="button"
            onClick={() => {
              const target = document.getElementById(id)
              if (!target) return
              target.focus({ preventScroll: true })
              target.scrollIntoView?.({ block: 'start', behavior: 'auto' })
            }}>
            <span>{label}</span><ArrowDownRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </button>
        ))}
      </div>
    </nav>
  )
}
