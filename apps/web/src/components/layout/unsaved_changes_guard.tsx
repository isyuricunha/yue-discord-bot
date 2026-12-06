import { useEffect, useId, useRef } from 'react'
import { useBlocker } from 'react-router-dom'
import { Button } from '../ui/button'

/** Protect a mounted editor, not same-page tab, query, or fragment changes. */
export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && currentLocation.pathname !== nextLocation.pathname)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const description = useId()

  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty])

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (!dirty) {
      blocker.proceed()
      return
    }
    const el = dialog.current
    if (!el) return
    el.showModal()
    return () => el.close()
  }, [blocker, dirty])

  if (blocker.state !== 'blocked' || !dirty) return null
  return (
    <dialog ref={dialog} aria-labelledby={title} aria-describedby={description}
      // Keep global panel shortcuts (including Escape-to-go-back) outside the modal.
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); blocker.reset() }}
      className="lumen-card fixed inset-0 m-auto max-w-[min(28rem,92vw)] space-y-4 p-6 text-foreground backdrop:bg-black/70">
      <h2 id={title} className="text-lg font-semibold">Descartar alterações?</h2>
      <p id={description} className="text-sm text-muted-foreground">Suas alterações ainda não foram salvas.</p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => blocker.reset()}>Continuar editando</Button>
        <Button type="button" onClick={() => blocker.proceed()}>Descartar e sair</Button>
      </div>
    </dialog>
  )
}
