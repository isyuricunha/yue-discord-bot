import { test, expect } from 'vitest'
import { brl_to_cents } from './support_money'

test('converts Brazilian currency without floating point rounding', () => {
  for (const [value, cents] of [['0,01', 1], ['10', 1000], ['10,5', 1050], ['1.234,56', 123456], [' 1000,99 ', 100099]] as const) {
    expect(brl_to_cents(value)).toBe(cents)
  }
})

test('rejects ambiguous, malformed, zero and unsafe amounts', () => {
  for (const value of ['10.00', '1.2.3', '0', '0,00', '-1,00', '1,234', '1.0000', '1e3', '9007199254740991', '']) {
    expect(brl_to_cents(value)).toBeNull()
  }
})
