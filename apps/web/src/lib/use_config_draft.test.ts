import { act, renderHook } from '@testing-library/react'
import { expect, test } from 'vitest'
import { useConfigDraft } from './use_config_draft'

const original = { enabled: false, limit: 10, roles: ['existing'] }

test('adopts changing untouched settings without replacing pending edits', () => {
  const { result, rerender } = renderHook(
    ({ baseline }) => useConfigDraft(baseline, original),
    { initialProps: { baseline: original } },
  )
  act(() => result.current.setConfig(current => ({ ...current, enabled: true })))
  rerender({ baseline: { ...original, limit: 15 } })
  expect(result.current.config).toEqual({ ...original, enabled: true, limit: 15 })
  expect(result.current.changes).toEqual({ enabled: true })
  expect(result.current.hasChanges).toBe(true)
  act(() => result.current.clearDraft())
  expect(result.current.config).toEqual({ ...original, limit: 15 })
  expect(result.current.hasChanges).toBe(false)
})

test('treats an externally applied edit as saved, including collections', () => {
  const { result, rerender } = renderHook(
    ({ baseline }) => useConfigDraft(baseline, original),
    { initialProps: { baseline: original } },
  )
  act(() => result.current.setConfig(current => ({ ...current, roles: ['updated'] })))
  rerender({ baseline: { ...original, roles: ['updated'] } })
  expect(result.current.hasChanges).toBe(false)
  rerender({ baseline: { ...original, roles: ['latest'] } })
  expect(result.current.config.roles).toEqual(['latest'])
})

test('reverting to the current value ends a dirty draft without saving', () => {
  const { result } = renderHook(() => useConfigDraft(original, original))
  act(() => {
    result.current.setConfig(current => ({ ...current, limit: 12 }))
    result.current.setConfig(current => ({ ...current, limit: 10 }))
  })
  expect(result.current.hasChanges).toBe(false)
  expect(result.current.config).toEqual(original)
})
