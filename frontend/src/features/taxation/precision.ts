// Work with integer paise and decimal percentages. Round once per line, half up.
export function checked(value: number) {
  if (!Number.isSafeInteger(value)) throw Error('Amount is outside the supported range.')
  return value
}
export function discountFor(gross: number, ...parts: string[]) {
  let hundredths = 0
  for (const raw of parts) {
    if (!raw) continue
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw))
      throw Error('Use a percentage with up to two decimal places.')
    const [whole, fraction = ''] = raw.split('.')
    hundredths += Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  }
  if (hundredths > 10000) throw Error('Total discount must be between 0 and 100%.')
  return Number((BigInt(checked(gross)) * BigInt(hundredths) + 5000n) / 10000n)
}
export function taxFor(net: number, rate: number, inclusive: boolean) {
  if (net < 0 || ![0, 5, 12, 18, 28].includes(rate)) throw Error('Check taxable value and GST rate.')
  const denominator = BigInt(inclusive ? 100 + rate : 100)
  return Number((BigInt(checked(net)) * BigInt(rate) + denominator / 2n) / denominator)
}
export function grams(kg: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(kg)) throw Error('Enter kg to three decimal places.')
  const [whole, fraction = ''] = kg.split('.')
  const value = checked(+whole * 1000 + Number(fraction.padEnd(3, '0')))
  if (value <= 0) throw Error('Weight must be positive.')
  return value
}
