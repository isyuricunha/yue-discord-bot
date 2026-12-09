/**
 * Select personalizado com busca e navegação por teclado
 *
 * @param {Object} props - Props do componente
 * @param {string} [props.value] - Valor controlado
 * @param {string} [props.defaultValue] - Valor padrão (não controlado)
 * @param {function} [props.onValueChange] - Callback quando valor muda
 * @param {boolean} [props.disabled=false] - Desabilitado
 * @param {string} [props.className] - Classes CSS adicionais
 * @param {string} [props.placeholder] - Texto placeholder
 * @param {React.ReactNode} props.children - Opções do select
 * @param {string} [props.name] - Nome do input oculto
 * @param {string} [props.id] - ID do componente
 * @param {string} [props['aria-label']] - Rótulo acessível
 * @param {React.Ref<HTMLButtonElement>} ref - Referência do botão
 * @returns {JSX.Element} Select renderizado
 */
import * as React from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { createPortal } from 'react-dom'

import { cn } from '../../lib/cn'

export const SELECT_LOCAL_VALUE_EVENT = 'yue:select-local-value'
export type select_local_value_detail = {
  value: string
  applied: boolean
}

type option_data = {
  value: string
  label: React.ReactNode
  disabled?: boolean
}

function extract_options(children: React.ReactNode) {
  const nodes = React.Children.toArray(children)
  const options: option_data[] = []

  for (const node of nodes) {
    if (!React.isValidElement(node)) continue
    if (node.type !== 'option') continue

    const props = node.props as React.OptionHTMLAttributes<HTMLOptionElement> & {
      children?: React.ReactNode
    }

    options.push({
      value: String(props.value ?? ''),
      label: props.children,
      disabled: Boolean(props.disabled),
    })
  }

  return options
}

type select_props = {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  className?: string
  placeholder?: string
  children?: React.ReactNode
  name?: string
  id?: string
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: React.AriaAttributes['aria-invalid']
}

export const Select = React.forwardRef<HTMLButtonElement, select_props>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      onValueChange,
      disabled,
      placeholder,
      name,
      id,
      'aria-label': ariaLabel,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
    },
    ref
  ) => {
    const options = React.useMemo(() => extract_options(children), [children])
    const is_controlled = typeof value === 'string'

    const [uncontrolled_value, setUncontrolledValue] = React.useState(defaultValue ?? '')
    const current_value = is_controlled ? value : uncontrolled_value

    const menu_id = React.useId()
    const [open, setOpen] = React.useState(false)
    const [search_query, setSearchQuery] = React.useState('')
    const [active_index, setActiveIndex] = React.useState<number>(-1)

    const filtered_options = React.useMemo(() => {
      if (!search_query) return options
      const q = search_query.toLowerCase()
      return options.filter((o) => {
        if (typeof o.label === 'string') return o.label.toLowerCase().includes(q)
        // Extract inner text if label is an array or object
        const labelStr = React.Children.toArray(o.label).reduce<string>((acc, child) => {
          if (typeof child === 'string') return acc + child
          if (typeof child === 'number') return acc + String(child)
          return acc
        }, '')
        if (labelStr) return labelStr.toLowerCase().includes(q)
        return String(o.value).toLowerCase().includes(q)
      })
    }, [options, search_query])

    const [menu_style, setMenuStyle] = React.useState<{
      left: number
      width: number
      top?: number
      bottom?: number
      maxHeight: number
    } | null>(null)

    const root_ref = React.useRef<HTMLDivElement | null>(null)
    const button_ref = React.useRef<HTMLButtonElement | null>(null)
    const menu_ref = React.useRef<HTMLDivElement | null>(null)

    const resolved_button_ref = React.useCallback(
      (node: HTMLButtonElement | null) => {
        button_ref.current = node

        if (!ref) return
        if (typeof ref === 'function') ref(node)
        else ref.current = node
      },
      [ref]
    )

    const selected = React.useMemo(
      () => options.find((o) => o.value === (current_value ?? '')),
      [options, current_value]
    )

    const label = selected?.label ?? placeholder ?? options[0]?.label ?? 'Selecionar'

    const close = React.useCallback(() => {
      setOpen(false)
      setActiveIndex(-1)
      setSearchQuery('')
    }, [])

    const commit_value = React.useCallback(
      (next: string) => {
        if (!is_controlled) setUncontrolledValue(next)
        onValueChange?.(next)
      },
      [is_controlled, onValueChange]
    )

    const navigate = (event: React.KeyboardEvent, fromSearch = false) => {
      const key = event.key
      if (key === 'Escape') {
        event.preventDefault()
        close()
        button_ref.current?.focus()
        return
      }
      if (key === 'Tab') {
        close()
        button_ref.current?.focus()
        return
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) && (!fromSearch || key.startsWith('Arrow'))) {
        event.preventDefault()
        const indices = filtered_options.flatMap((option, index) => option.disabled ? [] : [index])
        if (!indices.length) return
        const current = indices.indexOf(active_index)
        const next = key === 'Home' ? 0 : key === 'End' ? indices.length - 1
          : key === 'ArrowDown' ? Math.min(current + 1, indices.length - 1)
          : current < 0 ? indices.length - 1 : Math.max(current - 1, 0)
        setActiveIndex(indices[next]!)
        return
      }
      if (key === 'Enter' || (!fromSearch && key === ' ')) {
        event.preventDefault()
        const option = filtered_options[active_index]
        if (option && !option.disabled) {
          commit_value(option.value)
          close()
          button_ref.current?.focus()
        }
      }
    }

    React.useEffect(() => {
      if (!open || active_index < 0) return
      const option = document.getElementById(`${menu_id}-option-${active_index}`)
      if (options.length <= 5) option?.focus()
      option?.scrollIntoView?.({ block: 'nearest' })
    }, [open, active_index, menu_id, options.length, menu_style])

    React.useEffect(() => {
      if (disabled) close()
    }, [disabled, close])

    React.useEffect(() => {
      const root = root_ref.current
      if (!root) return

      const onLocalValue = (event: Event) => {
        if (disabled || !(event instanceof CustomEvent)) return
        const detail = event.detail as select_local_value_detail | undefined
        if (!detail || typeof detail.value !== 'string') return
        const option = options.find((candidate) => candidate.value === detail.value)
        if (!option || option.disabled) return

        commit_value(detail.value)
        detail.applied = true
      }

      root.addEventListener(SELECT_LOCAL_VALUE_EVENT, onLocalValue)
      return () => root.removeEventListener(SELECT_LOCAL_VALUE_EVENT, onLocalValue)
    }, [commit_value, disabled, options])

    React.useEffect(() => {
      if (!open) return

      const update_position = () => {
        const button = button_ref.current
        if (!button) return

        const rect = button.getBoundingClientRect()
        const margin = 8
        const max_height = 288
        const viewport_height = window.innerHeight
        const viewport_width = window.innerWidth

        const space_below = viewport_height - rect.bottom - margin
        const space_above = rect.top - margin
        const should_open_above = space_below < 200 && space_above > space_below

        const width = rect.width
        const left = Math.min(Math.max(rect.left, margin), Math.max(margin, viewport_width - width - margin))

        if (should_open_above) {
          setMenuStyle({
            left,
            width,
            bottom: viewport_height - rect.top + margin,
            maxHeight: Math.min(max_height, Math.max(120, space_above)),
          })
        } else {
          setMenuStyle({
            left,
            width,
            top: rect.bottom + margin,
            maxHeight: Math.min(max_height, Math.max(120, space_below)),
          })
        }
      }

      update_position()

      window.addEventListener('resize', update_position)
      window.addEventListener('scroll', update_position, true)

      const onPointerDown = (event: MouseEvent) => {
        const target = event.target
        if (!(target instanceof Node)) return
        if (root_ref.current && root_ref.current.contains(target)) return
        if (menu_ref.current && menu_ref.current.contains(target)) return
        close()
      }

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          close()
          button_ref.current?.focus()
        }
      }

      document.addEventListener('mousedown', onPointerDown)
      document.addEventListener('keydown', onKeyDown)

      return () => {
        window.removeEventListener('resize', update_position)
        window.removeEventListener('scroll', update_position, true)
        document.removeEventListener('mousedown', onPointerDown)
        document.removeEventListener('keydown', onKeyDown)
      }
    }, [open, close])

    const base =
      'flex h-9 w-full items-center justify-between rounded-xl border border-border/80 bg-input px-3 py-2 text-sm text-foreground shadow-innerBorder transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:border-accent/60 disabled:cursor-not-allowed disabled:opacity-55'

    const menu =
      open && menu_style
        ? createPortal(
          <div
            ref={menu_ref}
            className="lumen-floating fixed z-9999"
            style={{ left: menu_style.left, width: menu_style.width, top: menu_style.top, bottom: menu_style.bottom }}
          >
            {options.length > 5 && (
              <div className="relative p-2 border-b border-border/40">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Pesquisar..."
                  aria-label="Pesquisar opções"
                  role="combobox"
                  aria-expanded={true}
                  aria-controls={menu_id}
                  aria-autocomplete="list"
                  aria-activedescendant={active_index >= 0 ? `${menu_id}-option-${active_index}` : undefined}
                  className="w-full rounded-xl border border-border/60 bg-input pl-9 pr-3 py-1.5 font-mono text-sm outline-none transition-colors focus:border-accent/60"
                  value={search_query}
                  onChange={(e) => { setSearchQuery(e.target.value); setActiveIndex(-1) }}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    navigate(e, true)
                  }}
                  autoFocus
                />
              </div>
            )}
            <div id={menu_id} role="listbox" aria-label={ariaLabel ?? "Opções"} className="overflow-auto py-1" style={{ maxHeight: menu_style.maxHeight }}>
              {filtered_options.length === 0 && (
                <div className="py-3 text-center text-sm text-muted-foreground w-full">Nenhum resultado</div>
              )}
              {filtered_options.map((opt, idx) => {
                const is_selected = opt.value === (current_value ?? '')
                const is_active = idx === active_index

                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    id={`${menu_id}-option-${idx}`}
                    tabIndex={-1}
                    aria-selected={is_selected}
                    disabled={opt.disabled}
                    className={cn(
                      'mx-1 flex w-[calc(100%-0.5rem)] items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                      'hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50',
                      is_active && 'bg-surface-hover',
                      is_selected && 'border border-accent/30 bg-accent/10'
                    )}
                    onKeyDown={e => { e.stopPropagation(); navigate(e) }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (opt.disabled) return
                      commit_value(opt.value)
                      close()
                      button_ref.current?.focus()
                    }}
                  >
                    <span className="min-w-0 flex items-center gap-2 truncate">{opt.label}</span>
                    {is_selected && <Check className="h-4 w-4 shrink-0 text-accent" />}
                  </button>
                )
              })}
            </div>
          </div>,
          document.body
        )
        : null

    return (
      <div ref={root_ref} data-yue-select-control="true" className="relative">
        <input type="hidden" name={name} value={current_value ?? ''} />

        <button
          id={id}
          ref={resolved_button_ref}
          type="button"
          aria-labelledby={ariaLabel ? `${menu_id}-name ${menu_id}-value` : undefined}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? menu_id : undefined}
          disabled={disabled}
          className={cn(base, className)}
          onClick={() => {
            if (disabled) return
            setOpen((prev) => !prev)
          }}
          onKeyDown={(e) => {
            if (disabled) return

            if (open) { navigate(e); return }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setOpen(true)
              const selectedIdx = options.findIndex(o => o.value === current_value && !o.disabled)
              const idx = selectedIdx >= 0 ? selectedIdx : e.key === "ArrowUp" ? options.reduce((last, o, i) => o.disabled ? last : i, -1) : options.findIndex(o => !o.disabled)
              setActiveIndex(idx)
            }
          }}
        >
          {ariaLabel && <span id={`${menu_id}-name`} hidden>{ariaLabel}</span>}
          <span id={`${menu_id}-value`} className="min-w-0 truncate">{label}</span>
          <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>

        {menu}
      </div>
    )
  }
)

Select.displayName = 'Select'
