import assert from 'node:assert/strict'
import test from 'node:test'
import { pollService } from './poll.service'

const poll = {
  question: 'Qual opção?',
  options: [{ id: 0, text: 'A', votes: 1 }, { id: 1, text: 'B', votes: 2 }],
  multiVote: false,
  endsAt: new Date('2026-12-31T23:30:00-03:00'),
  createdAt: new Date('2026-12-25T15:00:00Z'),
  ended: false,
}

test('poll results use Portuguese singular, plural and decimal separator', () => {
  const { description } = pollService.buildPollResultsEmbed(poll).toJSON()
  assert.match(description ?? '', /1 voto \(33,3%\)/)
  assert.match(description ?? '', /2 votos \(66,7%\)/)
})

test('open polls show an absolute Discord timestamp across timezones and closed polls do not show a deadline', () => {
  const open = pollService.buildPollResultsEmbed(poll).toJSON()
  const closed = pollService.buildPollResultsEmbed({ ...poll, ended: true }).toJSON()
  assert.deepEqual(open.fields, [{ name: 'Encerra em', value: `<t:${Date.parse('2027-01-01T02:30:00Z') / 1000}:F>` }])
  assert.equal(closed.footer?.text, 'Votação encerrada')
  assert.equal(closed.fields, undefined)
})

test('poll result messages represent ties with Portuguese vote labels', () => {
  const tie = pollService.buildPollExpirationNotification({
    ...poll, options: poll.options.map(option => ({ ...option, votes: 1 })),
  })
  assert.match(tie, /Empate: A \(1 voto\), B \(1 voto\)/)
})
