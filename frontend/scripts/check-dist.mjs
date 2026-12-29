import { readdirSync, readFileSync } from 'node:fs'
for (const entry of readdirSync('dist/assets').filter((s) => s.endsWith('.js'))) {
  if (/@easy\.test|Inventory@123|dev-user/.test(readFileSync('dist/assets/' + entry, 'utf8')))
    throw Error('Mock account in ' + entry)
}
