import { cn } from '../../lib/cn'
export function SignalPulse({ className, agent = false, label = 'Pensando' }: {
  className?: string
  agent?: boolean
  label?: string
}) {
  return <span className={cn('lumen-pulse', agent && 'lumen-pulse-agent', className)} role="status" aria-label={label}>
    <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
  </span>
}
