import { replaceEqualDeep } from '@tanstack/react-query'
import { useState, type SetStateAction } from 'react'

/** Keep local settings edits separate from the most recent server representation. */
export function useConfigDraft<T extends object>(baseline: T | undefined, fallback: T) {
  const [state, setState] = useState<{ baseline: T | undefined; changes: Partial<T> }>({ baseline, changes: {} })
  const changes = { ...state.changes }
  let converged = false
  if (baseline !== state.baseline) {
    for (const key of Object.keys(changes) as (keyof T)[]) {
      if (replaceEqualDeep(baseline?.[key], changes[key]) !== baseline?.[key]) continue
      delete changes[key]
      converged = true
    }
    setState({ baseline, changes: converged ? changes : state.changes })
  }

  const config = { ...(baseline ?? fallback), ...changes }
  const setConfig = (update: SetStateAction<T>) => {
    if (!baseline) return
    setState(previous => {
      const before = { ...baseline, ...previous.changes }
      const after = typeof update === 'function' ? (update as (before: T) => T)(before) : update
      const patch = { ...previous.changes }
      for (const key of Object.keys(after) as (keyof T)[]) {
        if (replaceEqualDeep(before[key], after[key]) === before[key]) continue
        if (replaceEqualDeep(baseline[key], after[key]) === baseline[key]) delete patch[key]
        else patch[key] = after[key]
      }
      return { baseline, changes: patch }
    })
  }

  return {
    config,
    setConfig,
    changes,
    hasChanges: Object.keys(changes).length > 0,
    clearDraft: () => setState(current => ({ ...current, changes: {} })),
  }
}
