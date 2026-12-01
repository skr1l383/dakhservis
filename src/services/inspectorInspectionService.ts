import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.ts'
import { PHOTO_KIND, STATUS } from '../constants.ts'
import { insertPhotoRecord, listPhotosByRequestId, type PhotoRow } from '../models/photoModel.ts'
import {
  findInspectorInspectionById,
  listInspectorInspections,
  markInspectionMissed,
  saveInspectionResult,
  type DispatcherRequestRow,
} from '../models/requestModel.ts'
import { AppError } from '../utils/AppError.ts'
import { now } from '../utils/clock.ts'
import { isValidYmd, todayKyiv } from '../utils/dates.ts'
import { validateInspectionResult, validateMissedBody } from '../validators/inspectionValidators.ts'

function parseId(raw: string): number {
  if (!/^[1-9]\d*$/.test(raw)) throw AppError.notFound('Огляд не знайдено')
  return Number(raw)
}

function toPhotoDto(photo: PhotoRow) {
  return {
    id: photo.id,
    kind: photo.kind,
    mime: photo.mime,
    size: photo.size,
    url: `/api/photos/${photo.id}`,
  }
}

function toInspectionDto(row: DispatcherRequestRow) {
  const photos = listPhotosByRequestId(row.id)
  return {
    id: row.id,
    createdAt: row.created_at,
    clientName: row.client_name,
    phone: row.phone,
    address: row.address,
    roofType: row.roof_type,
    roofTypeOther: row.roof_type_other,
    description: row.description,
    isUrgent: Boolean(row.is_urgent),
    status: row.status,
    inspectionDate: row.inspection_date,
    needsRepair: row.needs_repair === null ? null : Boolean(row.needs_repair),
    resultComment: row.result_comment,
    resultAt: row.result_at,
    requestPhotos: photos.filter((p) => p.kind === PHOTO_KIND.REQUEST).map(toPhotoDto),
    resultPhotos: photos.filter((p) => p.kind === PHOTO_KIND.RESULT).map(toPhotoDto),
  }
}

export function listMyInspections(inspectorId: number, rawDate?: string) {
  const trimmed = rawDate?.trim() ?? ''
  let date: string
  if (!trimmed) {
    date = todayKyiv()
  } else if (isValidYmd(trimmed)) {
    date = trimmed
  } else {
    throw AppError.validation([{ field: 'date', message: 'Некоректна дата' }])
  }
  return listInspectorInspections(inspectorId, date).map(toInspectionDto)
}

export function getMyInspectionById(rawId: string, inspectorId: number) {
  const row = findInspectorInspectionById(parseId(rawId), inspectorId)
  if (!row) throw AppError.notFound('Огляд не знайдено')
  return toInspectionDto(row)
}

export function submitInspectionResult(
  rawId: string,
  inspectorId: number,
  body: unknown,
  files: unknown,
) {
  const id = parseId(rawId)
  const existing = findInspectorInspectionById(id, inspectorId)
  if (!existing) throw AppError.notFound('Огляд не знайдено')
  if (existing.status !== STATUS.ASSIGNED) {
    throw AppError.conflict('WRONG_STATUS', 'Результат огляду вже збережено')
  }

  const { needsRepair, comment, photos } = validateInspectionResult(body, files)
  const resultAt = now().toISOString()

  const writtenFiles: string[] = []
  try {
    if (photos.length > 0) {
      fs.mkdirSync(config.uploadsDir, { recursive: true })
    }
    const records: PhotoRow[] = photos.map((photo) => {
      const photoId = crypto.randomBytes(12).toString('hex')
      const filePath = path.join(config.uploadsDir, photoId)
      fs.writeFileSync(filePath, photo.buffer)
      writtenFiles.push(filePath)
      return {
        id: photoId,
        request_id: id,
        kind: PHOTO_KIND.RESULT,
        mime: photo.mime,
        size: photo.size,
        created_at: resultAt,
      }
    })

    saveInspectionResult(id, needsRepair, comment, resultAt)
    for (const record of records) {
      insertPhotoRecord(record)
    }
  } catch (err) {
    for (const filePath of writtenFiles) {
      fs.rmSync(filePath, { force: true })
    }
    throw err
  }

  return toInspectionDto(findInspectorInspectionById(id, inspectorId)!)
}

export function markInspectionAsMissed(rawId: string, inspectorId: number, body: unknown) {
  const id = parseId(rawId)
  const existing = findInspectorInspectionById(id, inspectorId)
  if (!existing) throw AppError.notFound('Огляд не знайдено')
  if (existing.status !== STATUS.ASSIGNED) {
    throw AppError.conflict('WRONG_STATUS', 'Позначити можна лише призначений огляд')
  }

  const { comment } = validateMissedBody(body)
  const missedAt = now().toISOString()
  markInspectionMissed(id, comment, missedAt)

  return {
    id,
    status: STATUS.NEW,
    missedComment: comment,
    missedAt,
  }
}
