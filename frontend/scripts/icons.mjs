import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome' })
for (const size of [192, 512]) {
  const p = await browser.newPage({ viewport: { width: size, height: size } })
  await p.setContent(
    '<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>' +
      readFileSync('public/icon.svg', 'utf8'),
  )
  await p.screenshot({ path: 'public/icon-' + size + '.png', omitBackground: true })
}
await browser.close()
