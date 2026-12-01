import { MAX_RESULT_PHOTOS } from '../constants.ts'
import { detectImageMime } from '../middleware/upload.ts'
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { requiredText } from './common.ts'

export interface ValidatedPhoto {
  buffer: Buffer
  mime: 'image/jpeg' | 'image/png'
  size: number
}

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

  const files = Array.isArray(rawFiles) ? (rawFiles as Express.Multer.File[]) : []
  const photos: ValidatedPhoto[] = []
  if (files.length > MAX_RESULT_PHOTOS) {
    issues.push({ field: 'photos', message: `Можна додати не більше ${MAX_RESULT_PHOTOS} фото` })
  } else {
    let invalidFormat = false
    for (const file of files) {
      const mime = detectImageMime(file.buffer)
      if (!mime) {
        invalidFormat = true
        break
      }
      photos.push({ buffer: file.buffer, mime, size: file.size })
    }
    if (invalidFormat) {
      issues.push({ field: 'photos', message: 'Дозволені лише фото у форматі JPEG або PNG' })
    }
  }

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
