import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

export type WorkspacePanel = { id: string; label: string; description: string; content: ReactNode }

/** Explicit, mounted workspaces preserve draft inputs and async state when changing tabs. */
export function WorkspaceTabs({ panels, label }: { panels: readonly WorkspacePanel[]; label: string }) {
  const base = useId()
  const [active, setActive] = useState(panels[0]?.id)
  const [focused, setFocused] = useState(panels[0]?.id)
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const selected = panels.find(p => p.id === active) ?? panels[0]
  const roving = panels.some(p=>p.id===focused) ? focused : selected?.id
  function onKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const size = panels.length
    let next: number
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index+1)%size
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index+size-1)%size
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = size-1
    else return
    event.preventDefault()
    const id = panels[next]?.id
    if (id) { setFocused(id); refs.current.get(id)?.focus() }
  }
  return <div className="lunar-workspace">
    <div className="lunar-workspace-tabs" role="tablist" aria-label={label} onBlur={event=>{
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(selected?.id)
    }}>
      {panels.map((panel,index)=><button key={panel.id} type="button" role="tab" id={base+'-tab-'+panel.id}
        ref={node=>{ if(node) refs.current.set(panel.id,node); else refs.current.delete(panel.id) }}
        aria-selected={selected?.id===panel.id} aria-controls={base+'-panel-'+panel.id}
        tabIndex={roving===panel.id?0:-1}
        onFocus={()=>setFocused(panel.id)} onKeyDown={event=>onKey(event,index)}
        onClick={()=>{setActive(panel.id);setFocused(panel.id)}}>
        <span aria-hidden="true" className="lunar-tab-number">{String(index+1).padStart(2,'0')}</span>
        <span>{panel.label}</span><ChevronRight aria-hidden="true" className="lunar-tab-chevron"/>
      </button>)}
    </div>
    <div className="lunar-workspace-body">
      {panels.map(panel=><section key={panel.id} role="tabpanel" id={base+'-panel-'+panel.id} aria-labelledby={base+'-tab-'+panel.id} tabIndex={0} hidden={selected?.id!==panel.id} className="lunar-workspace-panel">
        <header className="lunar-workspace-intro"><h2>{panel.label}</h2><p>{panel.description}</p></header>
        <div className="lunar-workspace-content">{panel.content}</div>
      </section>)}
    </div>
  </div>
}
