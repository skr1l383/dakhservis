import { PHOTO_KIND } from '../constants.ts'
import { listPhotosByRequestId, type PhotoRow } from '../models/photoModel.ts'
import {
  findInspectorInspectionById,
  listInspectorInspections,
  type DispatcherRequestRow,
} from '../models/requestModel.ts'
import { AppError } from '../utils/AppError.ts'
import { isValidYmd, todayKyiv } from '../utils/dates.ts'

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
