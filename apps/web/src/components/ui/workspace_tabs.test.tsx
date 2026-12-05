import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { WorkspaceTabs } from './workspace_tabs'

test('manual activation, keyboard focus and draft preservation', async () => {
  const user = userEvent.setup()
  render(<WorkspaceTabs label="Configuração" panels={[
    {id:'first',label:'Primeira',description:'Primeira etapa',content:<input aria-label="Rascunho" defaultValue="" />},
    {id:'second',label:'Segunda',description:'Segunda etapa',content:<button type="button">Outra ação</button>},
  ]}/>)
  const first=screen.getByRole('tab',{name:'Primeira'})
  const second=screen.getByRole('tab',{name:'Segunda'})
  expect(first).toHaveAttribute('aria-selected','true')
  expect(screen.queryByRole('button',{name:'Outra ação'})).not.toBeInTheDocument()
  await user.type(screen.getByRole('textbox',{name:'Rascunho'}),'não perder')
  await user.click(first)
  await user.keyboard('{ArrowRight}')
  expect(second).toHaveFocus()
  expect(first).toHaveAttribute('aria-selected','true')
  await user.keyboard('{Enter}')
  expect(second).toHaveAttribute('aria-selected','true')
  expect(within(screen.getByRole('tabpanel',{name:'Segunda'})).getByRole('button',{name:'Outra ação'})).toBeVisible()
  expect(screen.queryByRole('textbox',{name:'Rascunho'})).not.toBeInTheDocument()
  await user.keyboard('{Home}{Enter}')
  expect(screen.getByRole('textbox',{name:'Rascunho'})).toHaveValue('não perder')
  expect(first).toHaveAttribute('aria-selected','true')
})
