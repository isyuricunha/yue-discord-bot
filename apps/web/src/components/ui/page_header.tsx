import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

// Semantic colors from Luminous: each module gets its own identity without
// becoming a rainbow. Gold is the default for general-purpose pages.
type semantic_color = 'gold' | 'cyan' | 'green' | 'red' | 'purple' | 'blue'

const semantic_icon_classes: Record<semantic_color, string> = {
  gold: 'text-accent',
  cyan: 'text-info',
  green: 'text-success',
  red: 'text-danger',
  purple: 'text-agent',
  blue: 'text-info',
}

interface PageHeaderProps {
    icon: LucideIcon
    title: string
    description: string
    color?: semantic_color
    children?: React.ReactNode
    className?: string
}

export function PageHeader({ icon: Icon, title, description, color = 'gold', children, className }: PageHeaderProps) {
    return (
        <div className={cn('lumen-page-header flex flex-wrap items-center justify-between gap-3 sm:gap-4', className)}>
            <div className="flex min-w-0 items-start gap-4">
                <span className={cn(
                    'grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border/80',
                    semantic_icon_classes[color]
                )}>
                    <Icon className="h-5 w-5 shrink-0" />
                </span>
                <div className="min-w-0">
                    <h1 className="lumen-page-title text-foreground">{title}</h1>
                    <div className="mt-2 text-sm text-muted-foreground">{description}</div>
                </div>
            </div>
            {children}
        </div>
    )
}
