import { CANCELLED_BY, MAX_INSPECTIONS_PER_DAY, PHOTO_KIND, STATUS } from '../constants.ts'
import { listPhotosByRequestId, type PhotoRow } from '../models/photoModel.ts'
import {
  assignRequest,
  cancelActiveRequest,
  correctInspectionResult,
  countInspectorDayLoad,
  findDispatcherRequestById,
  listDispatcherRequests,
  setRequestUrgent,
  type DispatcherRequestRow,
} from '../models/requestModel.ts'
import { findInspectorById } from '../models/userModel.ts'
import { AppError } from '../utils/AppError.ts'
import { now } from '../utils/clock.ts'
import { validateAssignmentBody } from '../validators/assignmentValidators.ts'
import { parseCancelReason, parseListFilters, parseUrgent } from '../validators/dispatcherActionValidators.ts'
import { validateInspectionResult } from '../validators/inspectionValidators.ts'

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

export function listRequests(query: unknown = {}) {
  const filters = parseListFilters(query)
  if (filters.inspectorId && !findInspectorById(filters.inspectorId)) {
    throw AppError.validation([{ field: 'inspectorId', message: 'Оберіть інспектора зі списку' }])
  }
  return listDispatcherRequests(filters).map(toListItem)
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

const NOT_CANCELLABLE: Partial<Record<string, string>> = {
  [STATUS.INSPECTED]: 'Огляд уже проведено, тому заявку скасувати не можна',
  [STATUS.CANCELLED]: 'Заявку вже скасовано',
}

/** Скасування з причиною (AC-7.1 – AC-7.3); той самий скасувальник, що й у клієнта (T-06). */
export function cancelByDispatcher(rawId: string, body: unknown) {
  const id = parseId(rawId)
  const existing = findDispatcherRequestById(id)
  if (!existing) throw AppError.notFound('Заявку не знайдено')

  const blocked = NOT_CANCELLABLE[existing.status]
  if (blocked) throw AppError.conflict('WRONG_STATUS', blocked)

  const reason = parseCancelReason(body)
  if (!cancelActiveRequest(id, CANCELLED_BY.DISPATCHER, reason, now().toISOString())) {
    // Статус змінився між читанням і скасуванням (наприклад, інспектор щойно вніс результат)
    const current = findDispatcherRequestById(id)!
    throw AppError.conflict('WRONG_STATUS', NOT_CANCELLABLE[current.status] ?? 'Заявку вже не можна скасувати')
  }
  return getRequestById(String(id))
}

const NO_RESULT_YET = 'Результату ще немає: виправити можна лише проведений огляд'

/**
 * Виправлення результату (AC-11.2, AC-11.3). Правила ті самі, що в інспектора (T-12), тому й
 * перевірка та сама; фото не передаємо і не змінюємо (Р-9).
 */
export function correctResult(rawId: string, body: unknown) {
  const id = parseId(rawId)
  const existing = findDispatcherRequestById(id)
  if (!existing) throw AppError.notFound('Заявку не знайдено')
  if (existing.status !== STATUS.INSPECTED) throw AppError.conflict('WRONG_STATUS', NO_RESULT_YET)

  const { needsRepair, comment } = validateInspectionResult(body, undefined)
  if (!correctInspectionResult(id, needsRepair, comment, now().toISOString())) {
    throw AppError.conflict('WRONG_STATUS', NO_RESULT_YET)
  }
  return getRequestById(String(id))
}

/** Позначка «термінова» (AC-7.4, AC-7.5); порядок у списках змінюється сам, бо сортування за нею. */
export function setUrgency(rawId: string, body: unknown) {
  const id = parseId(rawId)
  const urgent = parseUrgent(body)
  if (!setRequestUrgent(id, urgent)) throw AppError.notFound('Заявку не знайдено')
  return getRequestById(String(id))
}
