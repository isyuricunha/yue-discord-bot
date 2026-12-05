// Accept Brazilian decimal commas and correctly grouped thousands only.
export function brl_to_cents(input: string) {
  const value = input.trim()
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value)) return null
  const [reais, cents = ''] = value.replace(/\./g, '').split(',')
  const total = Number(reais) * 100 + Number(cents.padEnd(2, '0'))
  return Number.isSafeInteger(total) && total > 0 ? total : null
}
