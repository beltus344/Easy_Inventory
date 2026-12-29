export function printDocument(size: string) {
  const rule = document.createElement('style')
  rule.textContent =
    '@page { size: ' +
    (['A4', 'A5'].includes(size) ? size : 'auto') +
    '; margin: ' +
    (size.includes('mm') ? '0' : '10mm') +
    '; }'
  document.head.append(rule)
  window.addEventListener('afterprint', () => rule.remove(), { once: true })
  window.print()
}
