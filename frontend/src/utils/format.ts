import { format, parseISO } from 'date-fns'
import { env } from '@/config'
const inr = new Intl.NumberFormat(env.VITE_DEFAULT_LOCALE, {
  style: 'currency',
  currency: env.VITE_DEFAULT_CURRENCY,
  maximumFractionDigits: 2,
})
export const money = (paise: number) => inr.format(paise / 100)
export function paise(value: unknown) {
  const str = String(value).trim()
  if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(str))
    throw Error('Enter a rupee amount with at most two decimal places.')
  return Math.round(Number(str) * 100)
}
export const today = (d = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: env.VITE_DEFAULT_TIMEZONE }).format(d)
export const dateLabel = (s: string) => format(parseISO(s.slice(0, 10)), 'dd MMM yyyy')
export const timeLabel = (d = new Date()) =>
  d.toLocaleTimeString('en-GB', {
    timeZone: env.VITE_DEFAULT_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
