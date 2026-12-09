import { cn } from '../../lib/cn'
import { AlertTriangle } from 'lucide-react'
import { Button } from './button'

type error_state_props = {
  title?: string
  description?: string
  actionLabel?: string
  onAction?: () => void
  className?: string
}

export function ErrorState({
  title = 'Algo deu errado',
  description,
  actionLabel = 'Tentar novamente',
  onAction,
  className,
}: error_state_props) {
  return (
    <section role="alert" className={cn("lunar-error",className)}>
      <div className='lunar-error-body'>
        <AlertTriangle className='h-6 w-6 shrink-0 text-danger' aria-hidden='true'/>
        <div className='min-w-0 space-y-2'>
        <div className="text-base font-semibold">{title}</div>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
        {onAction && (
          <div className="pt-2">
            <Button variant="outline" onClick={onAction}>
              {actionLabel}
            </Button>
          </div>
        )}
      </div></div>
    </section>
  )
}
