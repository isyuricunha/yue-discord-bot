import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import type { ModuleCard } from '../types'

export function GuildModuleCard({ item }: { item: ModuleCard }) {
  return (
    <Link to={item.to} className="lumen-module-link group" aria-label={`Acessar ${item.label} - ${item.description}`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-raised text-accent" aria-hidden="true">{item.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground group-hover:text-accent">{item.label}</span>
        <span className="mt-1 block text-sm text-muted-foreground">{item.description}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-accent" aria-hidden="true" />
    </Link>
  )
}
