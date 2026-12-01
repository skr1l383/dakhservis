import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { isValidInspectionDate } from '../utils/dates.ts'

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (/^[1-9]\d*$/.test(trimmed)) return Number(trimmed)
  }
  return null
}

export function validateAssignmentBody(body: unknown): { inspectorId: number; date: string } {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []

  const inspectorId = parsePositiveInt(data.inspectorId)
  if (inspectorId === null) {
    issues.push({ field: 'inspectorId', message: 'Оберіть інспектора' })
  }

  const date = typeof data.date === 'string' ? data.date.trim() : ''
  if (!date) {
    issues.push({ field: 'date', message: 'Оберіть дату огляду' })
  } else if (!isValidInspectionDate(date)) {
    issues.push({
      field: 'date',
      message: 'Можна обрати сьогодні або пізніший робочий день (пн–пт)',
    })
  }

  if (issues.length > 0) throw AppError.validation(issues)
  return { inspectorId: inspectorId!, date }
}
