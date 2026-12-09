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


test('select keyboard navigation skips disabled options and commits the highlighted value',()=>{
 const changed=vi.fn()
 render(<Select aria-label="Canal" defaultValue="a" onValueChange={changed}><option value="a">A</option><option value="b" disabled>B</option><option value="c">C</option></Select>)
 const button=screen.getByRole('button',{name:'Canal A'})
 fireEvent.keyDown(button,{key:'ArrowDown'})
 expect(screen.getByRole('listbox')).toBeInTheDocument()
 expect(screen.getByRole('option',{name:'A'})).toHaveFocus()
 fireEvent.keyDown(screen.getByRole('option',{name:'A'}),{key:'ArrowDown'})
 expect(screen.getByRole('option',{name:'C'})).toHaveFocus()
 fireEvent.keyDown(screen.getByRole('option',{name:'C'}),{key:'Enter'})
 expect(changed).toHaveBeenCalledExactlyOnceWith('c')
 expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
 expect(button).toHaveFocus()
})

test('searchable select supports arrow selection after filtering',()=>{
 const changed=vi.fn()
 render(<Select aria-label="Canal" onValueChange={changed}>{['Alpha','Beta','Gamma','Delta','Epsilon','Zeta'].map(value=><option key={value} value={value}>{value}</option>)}</Select>)
 fireEvent.click(screen.getByRole('button',{name:'Canal Alpha'}))
 const search=screen.getByRole('combobox',{name:'Pesquisar opções'})
 fireEvent.change(search,{target:{value:'gamma'}})
 fireEvent.keyDown(search,{key:'ArrowDown'})
 fireEvent.keyDown(search,{key:'Enter'})
 expect(changed).toHaveBeenCalledExactlyOnceWith('Gamma')
})
