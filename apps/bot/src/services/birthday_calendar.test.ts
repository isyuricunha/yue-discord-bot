import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAge, isValidBirthday } from './birthday_calendar'

test('age changes on the birthday instead of January 1 and never reveals an omitted year', () => {
  assert.equal(calculateAge(6, 12, 2000, new Date(2026, 11, 5, 23, 59)), 25)
  assert.equal(calculateAge(6, 12, 2000, new Date(2026, 11, 6)), 26)
  assert.equal(calculateAge(6, 12, 2000, new Date(2026, 11, 7)), 26)
  assert.equal(calculateAge(6, 12, null, new Date(2026, 11, 7)), null)
  assert.equal(calculateAge(29, 2, 2000, new Date(2025, 1, 28)), 24)
  assert.equal(calculateAge(29, 2, 2000, new Date(2025, 2, 1)), 25)
})

test('birthdays may be recorded without a year, but not on nonexistent or future dates', () => {
  const now = new Date(2026, 5, 1)
  assert.equal(isValidBirthday(29, 2), true)
  assert.equal(isValidBirthday(29, 2, 2025, now), false)
  assert.equal(isValidBirthday(1, 6, 2026, now), true)
  assert.equal(isValidBirthday(2, 6, 2026, now), false)
  assert.equal(isValidBirthday(31, 4, 2000, now), false)
  assert.equal(isValidBirthday(NaN, 4, 2000, now), false)
})

test('birthday availability and age follow the configured local midnight for the same instant', () => {
  const previous = process.env.TZ
  try {
    const instant = new Date('2026-12-06T01:30:00Z')
    process.env.TZ = 'UTC'
    assert.equal(calculateAge(6, 12, 2000, instant), 26)
    assert.equal(isValidBirthday(6, 12, 2026, instant), true)
    process.env.TZ = 'America/Sao_Paulo'
    assert.equal(calculateAge(6, 12, 2000, instant), 25)
    assert.equal(isValidBirthday(6, 12, 2026, instant), false)
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})
