// Заявка з боку клієнта: створення (T-03, також диспетчер за дзвінком у T-07) і статус (T-05).
import { CANCELLED_BY, PHOTO_KIND, STATUS } from '../constants.ts'
import {
  cancelActiveRequest,
  findClientRequest,
  insertNewRequest,
  type ClientRequestRow,
} from '../models/requestModel.ts'
import { AppError } from '../utils/AppError.ts'
import { now } from '../utils/clock.ts'
import { formatUaDate } from '../utils/dates.ts'
import { parseClientLookup } from '../validators/clientLookupValidators.ts'
import {
  CLIENT_CONSENT_MESSAGE,
  DISPATCHER_CONSENT_MESSAGE,
  parseNewRequest,
} from '../validators/requestValidators.ts'
import { persistWithPhotos } from './photoStorage.ts'

/**
 * createdByUserId: null - заявку подав клієнт сам; id диспетчера - вніс за дзвінком.
 * Поля й правила однакові (AC-4.2).
 */
export function createRequest(body: unknown, files: unknown, createdByUserId: number | null): { number: number } {
  const input = parseNewRequest(
    body,
    files,
    createdByUserId === null ? CLIENT_CONSENT_MESSAGE : DISPATCHER_CONSENT_MESSAGE,
  )
  const createdAt = now().toISOString()

  const number = persistWithPhotos(input.photos, PHOTO_KIND.REQUEST, createdAt, () =>
    insertNewRequest({
      client_name: input.clientName,
      phone: input.phone,
      address: input.address,
      roof_type: input.roofType,
      roof_type_other: input.roofTypeOther,
      description: input.description,
      desired_date: input.desiredDate,
      is_urgent: input.isUrgent,
      created_by_user_id: createdByUserId,
      created_at: createdAt,
    }),
  )
  return { number }
}

/** Текст статусу для клієнта за таблицею «Що бачить клієнт» у spec.md. */
function clientStatusText(row: ClientRequestRow): string {
  switch (row.status) {
    case STATUS.NEW:
      return 'Прийнята'
    case STATUS.ASSIGNED:
      return `Призначено огляд на ${formatUaDate(row.inspection_date!)}`
    case STATUS.INSPECTED:
      return 'Огляд проведено'
    case STATUS.CANCELLED:
      return 'Скасована'
  }
}

function toClientView(row: ClientRequestRow) {
  return {
    number: row.id,
    status: row.status,
    statusText: clientStatusText(row),
    createdAt: row.created_at,
    address: row.address,
    roofType: row.roof_type,
    roofTypeOther: row.roof_type_other,
    desiredDate: row.desired_date,
    inspectionDate: row.status === STATUS.ASSIGNED ? row.inspection_date : null,
    // Фото інспектора і позначку про виправлення клієнт не бачить (AC-2.4, Р-7)
    result:
      row.status === STATUS.INSPECTED
        ? { needsRepair: Boolean(row.needs_repair), comment: row.result_comment }
        : null,
    // Причину показуємо лише тоді, коли скасував диспетчер (AC-2.5); клієнт причину не вказує (Р-5)
    cancelReason:
      row.status === STATUS.CANCELLED && row.cancelled_by === CANCELLED_BY.DISPATCHER ? row.cancel_reason : null,
    canCancel: row.status === STATUS.NEW || row.status === STATUS.ASSIGNED,
  }
}

/** Заявка клієнта за номером і телефоном; однакова відповідь для «немає номера» і «телефон не той» (AC-2.2, AC-2.3). */
function findOwnRequest(number: number, phone: string): ClientRequestRow {
  const row = findClientRequest(number, phone)
  if (!row) throw AppError.notFound('Заявку не знайдено')
  return row
}

export function getStatusForClient(body: unknown) {
  const { number, phone } = parseClientLookup(body)
  return toClientView(findOwnRequest(number, phone))
}

/** Скасування клієнтом (AC-3.1, AC-3.2): лише до огляду і без причини (Р-5). */
export function cancelByClient(body: unknown) {
  const { number, phone } = parseClientLookup(body)
  const row = findOwnRequest(number, phone)

  if (!cancelActiveRequest(row.id, CANCELLED_BY.CLIENT, null, now().toISOString())) {
    // Статус читаємо ще раз: він міг змінитися між пошуком і скасуванням
    const current = findOwnRequest(number, phone)
    throw AppError.conflict(
      'WRONG_STATUS',
      current.status === STATUS.INSPECTED
        ? 'Огляд уже проведено, тому заявку скасувати не можна'
        : 'Заявку вже скасовано',
    )
  }
  return toClientView(findOwnRequest(number, phone))
}
