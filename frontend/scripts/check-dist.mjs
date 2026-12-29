import { readdirSync, readFileSync } from 'node:fs'
for (const entry of readdirSync('dist/assets').filter((s) => s.endsWith('.js'))) {
  if (/@easy\.test|Inventory@123|dev-user/.test(readFileSync('dist/assets/' + entry, 'utf8')))
    throw Error('Mock account in ' + entry)
}
// Report the file only. Matched text must never be logged.
const markers = [
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /(?:postgres(?:ql)?|rediss?):\/\/[^/\s:]+:[^/\s]+@/i,
  /(?:AKIA|ASIA)[0-9A-Z]{16}/,
  /(?:sk_live_|gh[pousr]_|github_pat_)[a-zA-Z0-9_]{20,}/,
  /VITE_\w*(?:PASSWORD|PRIVATE_KEY|SECRET|ACCESS_TOKEN)/,
]
for (const name of readdirSync('dist', { recursive: true }).filter((n) =>
  /\.(js|html|map|json)$/i.test(n),
)) {
  const contents = readFileSync('dist/' + name, 'utf8')
  if (markers.some((pattern) => pattern.test(contents))) throw Error('Potential credential in ' + name)
}
