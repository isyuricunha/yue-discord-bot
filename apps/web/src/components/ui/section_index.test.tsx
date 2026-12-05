import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { SectionIndex } from './section_index'

test('jump focuses the destination without remounting or clearing the draft', async () => {
  render(<><SectionIndex sections={[{id:'rules',label:'Regras'}]} /><h2 id="rules" tabIndex={-1}>Regras</h2><input aria-label="Rascunho" defaultValue="preservado" /></>)
  const heading = screen.getByRole('heading', {name:'Regras'})
  const scroll = vi.fn()
  Object.defineProperty(heading, 'scrollIntoView', {value:scroll, configurable:true})
  const draft = screen.getByRole('textbox', {name:'Rascunho'})
  await userEvent.type(draft, '!')
  await userEvent.click(screen.getByRole('button', {name:'Regras'}))
  expect(heading).toHaveFocus()
  expect(scroll).toHaveBeenCalledWith({block:'start',behavior:'auto'})
  expect(draft).toHaveValue('preservado!')
})
