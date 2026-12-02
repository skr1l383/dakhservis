// Дії диспетчера з карткою заявки (T-10), plan.md «Диспетчер».
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { requiredText } from './common.ts'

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
