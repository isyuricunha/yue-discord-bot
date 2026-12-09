import { useState } from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { GiveawayPageControls, useGiveawayPager } from './pager'

function Fixture() {
  const [scope, setScope] = useState('a')
  const participants = useGiveawayPager(scope)
  const winners = useGiveawayPager(scope)
  return <>
    <button onClick={() => setScope('b')}>Outro sorteio</button>
    <p>{participants.cursor ?? 'initial'} / {winners.cursor ?? 'initial'}</p>
    <GiveawayPageControls label="participantes" pager={participants} nextCursor={participants.cursor ? null : 'entries-next'}/>
    <GiveawayPageControls label="vencedores" pager={winners} nextCursor={winners.cursor ? null : 'winners-next'}/>
  </>
}

test('pages for entrants and winners are independently navigable and scoped to the selected giveaway', () => {
  render(<Fixture />)
  const entries = within(screen.getByRole('navigation', { name: /participantes/ }))
  const winners = within(screen.getByRole('navigation', { name: /vencedores/ }))
  expect(entries.getByRole('button', { name: 'Anterior' })).toBeDisabled()
  fireEvent.click(entries.getByRole('button', { name: 'Próxima' }))
  expect(screen.getByText('entries-next / initial')).toBeInTheDocument()
  expect(entries.getByRole('button', { name: 'Próxima' })).toBeDisabled()
  fireEvent.click(winners.getByRole('button', { name: 'Próxima' }))
  expect(screen.getByText('entries-next / winners-next')).toBeInTheDocument()
  fireEvent.click(entries.getByRole('button', { name: 'Anterior' }))
  expect(screen.getByText('initial / winners-next')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Outro sorteio' }))
  expect(screen.getByText('initial / initial')).toBeInTheDocument()
})
