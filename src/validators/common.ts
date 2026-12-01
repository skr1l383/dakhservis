// Спільні перевірки полів. Кожна функція не кидає помилку одразу, а додає її в issues,
// щоб клієнт побачив усі неправильні поля за один раз (AC-1.2), а не по одному.
import type { FieldIssue } from '../utils/AppError.ts'

export function requiredText(
  issues: FieldIssue[],
  value: unknown,
  field: string,
  message: string,
  maxLength = 1000,
): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) issues.push({ field, message })
  else if (text.length > maxLength) issues.push({ field, message: `Не більше ${maxLength} символів` })
  return text
}

/**
 * Галочка з форми. Браузер надсилає позначений чекбокс як «on», а непозначений не надсилає
 * взагалі; з JSON приходить true. Усе інше вважаємо «не позначено».
 */
export function isChecked(value: unknown): boolean {
  return value === true || value === 'on' || value === 'true' || value === '1'
}
