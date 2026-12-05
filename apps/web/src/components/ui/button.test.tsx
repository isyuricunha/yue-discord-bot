import { render, screen } from '@testing-library/react'
import { test, expect } from 'vitest'
import { Save, Trash2 } from 'lucide-react'
import { Button } from './button'

test('uses visible text as the accessible name even when it includes an icon', () => {
  render(<Button><Save aria-hidden="true" /><span>Salvar configurações</span></Button>)
  expect(screen.getByRole('button', { name: 'Salvar configurações' })).toBeInTheDocument()
})

test('preserves explicit icon-only names and keeps the loading button disabled', () => {
  render(<><Button aria-label="Arquivar"><Trash2 /></Button><Button isLoading>Salvar</Button></>)
  expect(screen.getByRole('button', { name: 'Arquivar' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled()
})
