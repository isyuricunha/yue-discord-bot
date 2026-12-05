import { render, screen, fireEvent, act } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import { Tooltip } from './tooltip'

test('tooltip preserves existing descriptions and cancels duplicate pending timers on escape',()=>{
 vi.useFakeTimers()
 try {
  render(<><span id="hint">Hint</span><Tooltip content="Details" delay={200}><button aria-describedby="hint">Action</button></Tooltip></>)
  const button=screen.getByRole('button',{name:'Action'})
  const tooltip=screen.getByRole('tooltip')
  expect(button).toHaveAccessibleDescription('Hint Details')
  fireEvent.focus(button)
  fireEvent.mouseEnter(button.parentElement!)
  fireEvent.keyDown(button,{key:'Escape'})
  act(()=>vi.advanceTimersByTime(250))
  expect(tooltip).toHaveClass('sr-only')
  fireEvent.focus(button)
  act(()=>vi.advanceTimersByTime(250))
  expect(tooltip).not.toHaveClass('sr-only')
 } finally {vi.useRealTimers()}
})
