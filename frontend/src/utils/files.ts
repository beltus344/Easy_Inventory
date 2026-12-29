export function download(filename: string, content: string, type = 'text/csv') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function csvCell(value: string) {
  const s = String(value ?? '')
  const unsafe = /^\s*[=+@＝＋＠－\t\n\r-]/u.test(s)
  return '"' + (unsafe ? "'" : '') + s.replaceAll('"', '""') + '"'
}
