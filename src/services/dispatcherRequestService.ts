import { MAX_INSPECTIONS_PER_DAY, PHOTO_KIND, STATUS } from '../constants.ts'
import { listPhotosByRequestId, type PhotoRow } from '../models/photoModel.ts'
import {
  assignRequest,
  countInspectorDayLoad,
  findDispatcherRequestById,
  listDispatcherRequests,
  type DispatcherRequestRow,
} from '../models/requestModel.ts'
import { findInspectorById } from '../models/userModel.ts'
import { AppError } from '../utils/AppError.ts'
import { validateAssignmentBody } from '../validators/assignmentValidators.ts'

function parseId(raw: string): number {
  if (!/^[1-9]\d*$/.test(raw)) throw AppError.notFound('Заявку не знайдено')
  return Number(raw)
}

function toListItem(row: DispatcherRequestRow) {
  return {
    id: row.id,
    createdAt: row.created_at,
    clientName: row.client_name,
    phone: row.phone,
    address: row.address,
    roofType: row.roof_type,
    roofTypeOther: row.roof_type_other,
    desiredDate: row.desired_date,
    isUrgent: Boolean(row.is_urgent),
    status: row.status,
    inspectorId: row.inspector_id,
    inspectorName: row.inspector_name,
    inspectionDate: row.inspection_date,
    missedComment: row.missed_comment,
    missedAt: row.missed_at,
    cancelledBy: row.cancelled_by,
    cancelReason: row.cancel_reason,
  }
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

export function listRequests() {
  return listDispatcherRequests().map(toListItem)
}

export function getRequestById(rawId: string) {
  const row = findDispatcherRequestById(parseId(rawId))
  if (!row) throw AppError.notFound('Заявку не знайдено')

  const photos = listPhotosByRequestId(row.id)
  return {
    ...toListItem(row),
    description: row.description,
    consent: Boolean(row.consent),
    createdByUserId: row.created_by_user_id,
    cancelledAt: row.cancelled_at,
    needsRepair: row.needs_repair === null ? null : Boolean(row.needs_repair),
    resultComment: row.result_comment,
    resultAt: row.result_at,
    resultCorrectedAt: row.result_corrected_at,
    requestPhotos: photos.filter((p) => p.kind === PHOTO_KIND.REQUEST).map(toPhotoDto),
    resultPhotos: photos.filter((p) => p.kind === PHOTO_KIND.RESULT).map(toPhotoDto),
  }
}

export function assignRequestToInspector(rawId: string, body: unknown) {
  const id = parseId(rawId)
  const existing = findDispatcherRequestById(id)
  if (!existing) throw AppError.notFound('Заявку не знайдено')

  if (existing.status !== STATUS.NEW && existing.status !== STATUS.ASSIGNED) {
    throw AppError.conflict('WRONG_STATUS', 'Не можна призначити інспектора для заявки в цьому статусі')
  }

  const { inspectorId, date } = validateAssignmentBody(body)
  if (!findInspectorById(inspectorId)) {
    throw AppError.validation([{ field: 'inspectorId', message: 'Оберіть інспектора зі списку' }])
  }

  if (countInspectorDayLoad(inspectorId, date, id) >= MAX_INSPECTIONS_PER_DAY) {
    throw AppError.conflict('INSPECTOR_DAY_FULL', 'В інспектора вже 4 огляди на цей день')
  }

  assignRequest(id, inspectorId, date)
  return getRequestById(String(id))
}
