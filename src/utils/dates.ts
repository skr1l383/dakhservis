// Дати всюди - рядки YYYY-MM-DD: їх можна порівнювати як рядки, і в них немає часу та
// часового поясу, які зсувають день. «Сьогодні» рахується за Києвом (plan.md, «Дати»).
import { config } from '../config.ts'
import { DESIRED_DATE_MAX_DAYS } from '../constants.ts'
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

/** 2026-12-05 → 05.12.2026, як дату звикли бачити в Україні. */
export function formatUaDate(ymd: string): string {
  const [year, month, day] = ymd.split('-')
  return `${day}.${month}.${year}`
}

/** Дата через days днів; Date.UTC сам переносить через кінець місяця і року. */
export function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export type DesiredDateIssue = 'invalid' | 'too_early' | 'too_late' | 'weekend'

/**
 * Бажана дата клієнта (AC-1.5 – AC-1.7): від завтра до сьогодні + 30 днів включно, лише пн–пт.
 * Повертає першу з порушених умов у порядку з plan.md або null, якщо дата підходить.
 */
export function checkDesiredDate(ymd: string): DesiredDateIssue | null {
  if (!isValidYmd(ymd)) return 'invalid'
  const today = todayKyiv()
  if (ymd <= today) return 'too_early'
  if (ymd > addDays(today, DESIRED_DATE_MAX_DAYS)) return 'too_late'
  if (!isWorkday(ymd)) return 'weekend'
  return null
}
