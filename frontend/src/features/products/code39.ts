// Basic Code 39 subset for existing internal codes. '*' is reserved for framing.
const groups = ['UVWXYZ-. *', '1234567890', 'ABCDEFGHIJ', 'KLMNOPQRST']
const pairs = ['04', '14', '01', '24', '02', '12', '34', '03', '13', '23']
export function code39(value: string) {
  if (!/^[A-Z0-9. -]{1,32}$/.test(value))
    throw Error('Use 1–32 uppercase letters, digits, spaces, dots or hyphens.')
  let x = 10
  const bars: { x: number; width: number }[] = []
  for (const symbol of '*' + value + '*') {
    const space = groups.findIndex((g) => g.includes(symbol))
    const pair = pairs[groups[space].indexOf(symbol)]
    for (let i = 0; i < 5; i++) {
      const width = pair.includes(String(i)) ? 3 : 1
      bars.push({ x, width })
      x += width + (i === space ? 3 : 1)
    }
  }
  return { bars, width: x + 9 }
}
