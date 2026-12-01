import { MAX_RESULT_PHOTOS } from '../constants.ts'
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { requiredText } from './common.ts'
import { validatePhotos } from './photoValidators.ts'

function parseNeedsRepair(raw: unknown): boolean | null {
  if (raw === true || raw === 'true' || raw === '1') return true
  if (raw === false || raw === 'false' || raw === '0') return false
  return null
}

export function validateInspectionResult(body: unknown, rawFiles: unknown) {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []

  const needsRepair = parseNeedsRepair(data.needsRepair)
  if (needsRepair === null) {
    issues.push({ field: 'needsRepair', message: 'Оберіть висновок огляду' })
  }

  const comment = typeof data.comment === 'string' ? data.comment.trim() : ''
  if (comment.length > 2000) {
    issues.push({ field: 'comment', message: 'Не більше 2000 символів' })
  } else if (needsRepair === true && !comment) {
    issues.push({ field: 'comment', message: 'Вкажіть коментар, якщо потрібен ремонт' })
  }

  const photos = validatePhotos(issues, rawFiles, MAX_RESULT_PHOTOS)

  if (issues.length > 0) throw AppError.validation(issues)

  return {
    needsRepair: needsRepair!,
    comment: comment || null,
    photos,
  }
}

export function validateMissedBody(body: unknown): { comment: string } {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []
  const comment = requiredText(issues, data.comment, 'comment', 'Вкажіть причину, чому огляд не відбувся', 2000)
  if (issues.length > 0) throw AppError.validation(issues)
  return { comment }
}
