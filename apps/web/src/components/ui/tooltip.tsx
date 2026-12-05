/**
 * Componente Tooltip para dicas de contexto
 *
 * @param {Object} props - Props do componente
 * @param {React.ReactNode} props.children - Elemento alvo
 * @param {string} props.content - Conteúdo da tooltip
 * @param {'top' | 'bottom' | 'left' | 'right'} [props.position='top'] - Posição da tooltip
 * @param {number} [props.delay=200] - Delay para exibição em ms
 * @returns {JSX.Element} Tooltip renderizada
 */
import * as React from 'react'
import { cn } from '../../lib/cn'

interface TooltipProps {
  children: React.ReactNode
  content: string
  position?: 'top' | 'bottom' | 'left' | 'right'
  delay?: number
}

export function Tooltip({
  children,
  content,
  position = 'top',
  delay = 200
}: TooltipProps) {
  const [isVisible, setIsVisible] = React.useState(false)
  const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const tooltipId = React.useId()
  const show = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null
      setIsVisible(true)
    }, delay)
  }

  const hide = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    setIsVisible(false)
  }

  React.useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  }

  const arrowClasses = {
    top: 'top-full left-1/2 -translate-x-1/2 border-t-border border-b-transparent border-l-transparent border-r-transparent',
    bottom: 'bottom-full left-1/2 -translate-x-1/2 border-b-border border-t-transparent border-l-transparent border-r-transparent',
    left: 'left-full top-1/2 -translate-y-1/2 border-l-border border-r-transparent border-t-transparent border-b-transparent',
    right: 'right-full top-1/2 -translate-y-1/2 border-r-border border-l-transparent border-t-transparent border-b-transparent',
  }

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={event => { if (event.key === 'Escape') hide() }}
    >
      {React.isValidElement<{ 'aria-describedby'?: string }>(children)
        ? React.cloneElement(children, { 'aria-describedby': [children.props['aria-describedby'], tooltipId].filter(Boolean).join(' ') })
        : children}
      <div
          id={tooltipId}
          className={cn(
            !isVisible && 'sr-only',
            isVisible && 'absolute z-50 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs',
            isVisible && 'border border-border/80 bg-tooltip text-foreground shadow-tooltip animate-scale-in',
            isVisible && positionClasses[position]
          )}
          role="tooltip"
        >
          {content}
          <span
            className={cn(
              'absolute w-0 h-0 border-4',
              arrowClasses[position]
            )}
          />
        </div>
    </div>
  )
}
