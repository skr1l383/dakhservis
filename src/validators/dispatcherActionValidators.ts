// Дії диспетчера: картка заявки (T-10) і фільтри списку (T-15), plan.md «Диспетчер».
import { STATUS, type Status } from '../constants.ts'
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { requiredText } from './common.ts'

const STATUSES: readonly string[] = Object.values(STATUS)

/** Фільтри списку (AC-5.5, AC-5.6): порожній параметр - «усі». Чи це справді інспектор, перевіряє сервіс. */
export function parseListFilters(query: unknown): { status?: Status; inspectorId?: number } {
  const data = typeof query === 'object' && query !== null ? (query as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []
  const filters: { status?: Status; inspectorId?: number } = {}

  // ?status=a&status=b приходить масивом: це не «усі», а помилка запиту (T-19)
  if (Array.isArray(data.status)) issues.push({ field: 'status', message: 'Оберіть один статус' })
  if (Array.isArray(data.inspectorId)) issues.push({ field: 'inspectorId', message: 'Оберіть одного інспектора' })

  const status = typeof data.status === 'string' ? data.status.trim() : ''
  if (status) {
    if (STATUSES.includes(status)) filters.status = status as Status
    else issues.push({ field: 'status', message: 'Невідомий статус заявки' })
  }

  const inspector = typeof data.inspectorId === 'string' ? data.inspectorId.trim() : ''
  if (inspector) {
    if (/^[1-9]\d{0,8}$/.test(inspector)) filters.inspectorId = Number(inspector)
    else issues.push({ field: 'inspectorId', message: 'Оберіть інспектора зі списку' })
  }

  if (issues.length > 0) throw AppError.validation(issues)
  return filters
}

export const CANCEL_REASON_MAX = 500

/** Причина скасування обов'язкова (AC-7.2): клієнт її побачить (AC-2.5). */
export function parseCancelReason(body: unknown): string {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []
  const reason = requiredText(
    issues,
    data.reason,
    'reason',
    'Вкажіть причину скасування: клієнт побачить її у статусі заявки',
    CANCEL_REASON_MAX,
  )
  if (issues.length > 0) throw AppError.validation(issues)
  return reason
}

/** Терміновість - лише справжні true або false з JSON, щоб «yes» чи 1 не стали випадковою позначкою. */
export function parseUrgent(body: unknown): boolean {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  if (typeof data.urgent !== 'boolean') {
    throw AppError.validation([{ field: 'urgent', message: 'Вкажіть, термінова заявка чи ні' }])
  }
  return data.urgent
}
