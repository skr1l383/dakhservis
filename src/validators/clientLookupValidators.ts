// Пошук заявки клієнтом за номером і телефоном (T-05, T-06), plan.md «Статус для клієнта».
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { normalizePhone } from '../utils/phone.ts'
import { PHONE_EXAMPLE_MESSAGE } from './requestValidators.ts'

export interface ClientLookup {
  number: number
  phone: string
}

/** Номер приймаємо так, як його природно перепише людина з екрана: «17», «№17», «№ 17». */
function parseNumber(value: unknown): number | null {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : ''
  const match = raw.trim().match(/^№?\s*(\d{1,9})$/)
  if (!match) return null
  const number = Number(match[1])
  return number > 0 ? number : null
}

export function parseClientLookup(body: unknown): ClientLookup {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []

  const rawNumber = typeof data.number === 'string' ? data.number.trim() : data.number
  const number = parseNumber(rawNumber)
  if (rawNumber === '' || rawNumber === undefined || rawNumber === null) {
    issues.push({ field: 'number', message: 'Введіть номер заявки' })
  } else if (number === null) {
    issues.push({ field: 'number', message: 'Номер заявки - це число, наприклад 17' })
  }

  const rawPhone = typeof data.phone === 'string' ? data.phone.trim() : ''
  const phone = rawPhone ? normalizePhone(rawPhone) : null
  if (!rawPhone) issues.push({ field: 'phone', message: 'Введіть телефон, вказаний у заявці' })
  else if (!phone) issues.push({ field: 'phone', message: PHONE_EXAMPLE_MESSAGE })

  if (issues.length > 0) throw AppError.validation(issues)
  return { number: number!, phone: phone! }
}
