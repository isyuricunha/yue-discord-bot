/**
 * Card de estatísticas reutilizável com ícone, valor e label.
 */
import * as React from 'react'

import { cn } from '../../lib/cn'

type stat_card_props = {
    icon: React.ReactNode
    value: React.ReactNode
    label: string
    isLoading?: boolean
    className?: string
}

export function StatCard({
    icon,
    value,
    label,
    isLoading = false,
    className,
}: stat_card_props) {
    return (
        <div
            className={cn(
                'lumen-stat',
                className
            )}
        >
            <div className="flex flex-col items-start gap-3">
                <div className="text-accent/80" aria-hidden="true">
                    {icon}
                </div>
                <div className="lumen-stat-value text-foreground">
                    {isLoading ? (
                        <span className="lumen-text-shimmer font-mono">---</span>
                    ) : (
                        value
                    )}
                </div>
                <div className="text-xs text-muted-foreground">{label}</div>
            </div>
        </div>
    )
}
