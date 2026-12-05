import { render, screen, fireEvent } from '@testing-library/react'
import { test, expect, vi } from 'vitest'
import { Select } from './select'
import { FormField } from './form_field'

test('select exposes form field errors through its visible interactive control',()=>{
 render(<FormField label="Canal" error="Selecione um canal"><Select><option value="a">A</option></Select></FormField>)
 const button=screen.getByRole('button',{name:'Canal'})
 expect(button).toHaveAttribute('aria-invalid','true')
 expect(button).toHaveAccessibleDescription('Selecione um canal')
})
