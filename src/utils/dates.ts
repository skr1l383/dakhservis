import { config } from '../config.ts'
import { now } from './clock.ts'

/** Поточна дата YYYY-MM-DD у часовому поясі Europe/Kyiv. */
export function todayKyiv(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now())
}

export function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false
  const [yStr, mStr, dStr] = ymd.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  const day = Number(dStr)
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

export function isWorkday(ymd: string): boolean {
  const day = new Date(`${ymd}T12:00:00Z`).getUTCDay()
  return day >= 1 && day <= 5
}

export function isValidInspectionDate(ymd: string): boolean {
  return isValidYmd(ymd) && ymd >= todayKyiv() && isWorkday(ymd)
}
