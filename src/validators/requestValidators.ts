// Поля нової заявки: однакові для клієнта (T-03) і диспетчера (T-07), plan.md «Поля заявки».
// Помилки всіх полів збираються разом, щоб людина виправила все за один раз (AC-1.2).
import { MAX_REQUEST_PHOTOS, REQUEST_FIELD_MAX, ROOF_TYPE, type RoofType } from '../constants.ts'
import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { checkDesiredDate, type DesiredDateIssue } from '../utils/dates.ts'
import { normalizePhone } from '../utils/phone.ts'
import { isChecked, requiredText } from './common.ts'
import { validatePhotos, type ValidatedPhoto } from './photoValidators.ts'

export interface NewRequestInput {
  clientName: string
  phone: string
  address: string
  roofType: RoofType
  roofTypeOther: string | null
  description: string
  desiredDate: string
  isUrgent: boolean
  photos: ValidatedPhoto[]
}

const ROOF_TYPES: readonly string[] = Object.values(ROOF_TYPE)

const DESIRED_DATE_MESSAGE: Record<DesiredDateIssue, string> = {
  invalid: 'Оберіть дату з календаря',
  too_early: 'Найраніше можна обрати завтра',
  too_late: 'Можна обрати не далі ніж на 30 днів наперед',
  weekend: 'Можна обрати лише робочий день (пн–пт)',
}

export const PHONE_EXAMPLE_MESSAGE = 'Введіть український номер, наприклад +380671234567 або 0671234567'

/** Рядок без пробілів по краях; усе, що не рядок (наприклад, поле надіслане двічі), вважаємо порожнім. */
const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

export const CLIENT_CONSENT_MESSAGE = 'Без згоди на обробку персональних даних подати заявку не можна'
// Диспетчер вносить заявку за дзвінком, тож галочку ставить він, коли клієнт погодився (Р-6, AC-4.4)
export const DISPATCHER_CONSENT_MESSAGE = 'Спершу запитайте згоду клієнта на обробку персональних даних і поставте галочку'

export function parseNewRequest(
  body: unknown,
  rawFiles: unknown,
  consentMessage: string = CLIENT_CONSENT_MESSAGE,
): NewRequestInput {
  const data = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const issues: FieldIssue[] = []

  const clientName = requiredText(issues, data.clientName, 'clientName', "Вкажіть ваше ім'я", REQUEST_FIELD_MAX.CLIENT_NAME)

  // Телефон, тип даху і дата мають власний формат, тож замість «задовго» людина бачить, як правильно
  const rawPhone = trimmed(data.phone)
  const phone = rawPhone ? normalizePhone(rawPhone) : null
  if (!rawPhone) issues.push({ field: 'phone', message: 'Вкажіть телефон' })
  else if (!phone) issues.push({ field: 'phone', message: PHONE_EXAMPLE_MESSAGE })

  const address = requiredText(issues, data.address, 'address', 'Вкажіть адресу будинку чи складу', REQUEST_FIELD_MAX.ADDRESS)

  const roofType = trimmed(data.roofType)
  if (!roofType) issues.push({ field: 'roofType', message: 'Оберіть тип даху' })
  else if (!ROOF_TYPES.includes(roofType)) issues.push({ field: 'roofType', message: 'Оберіть тип даху зі списку' })

  // Уточнення потрібне лише для «інше»; для типу зі списку його не зберігаємо, навіть якщо прийшло
  let roofTypeOther: string | null = null
  if (roofType === ROOF_TYPE.OTHER) {
    roofTypeOther = requiredText(
      issues,
      data.roofTypeOther,
      'roofTypeOther',
      'Уточніть, який у вас дах',
      REQUEST_FIELD_MAX.ROOF_TYPE_OTHER,
    )
  }

  const description = requiredText(
    issues,
    data.description,
    'description',
    'Опишіть, що сталося з дахом',
    REQUEST_FIELD_MAX.DESCRIPTION,
  )

  const desiredDate = trimmed(data.desiredDate)
  const dateIssue = desiredDate ? checkDesiredDate(desiredDate) : null
  if (!desiredDate) issues.push({ field: 'desiredDate', message: 'Оберіть бажану дату огляду' })
  else if (dateIssue) issues.push({ field: 'desiredDate', message: DESIRED_DATE_MESSAGE[dateIssue] })

  if (!isChecked(data.consent)) issues.push({ field: 'consent', message: consentMessage })

  const photos = validatePhotos(issues, rawFiles, MAX_REQUEST_PHOTOS)

  if (issues.length > 0) throw AppError.validation(issues)

  return {
    clientName,
    phone: phone!,
    address,
    roofType: roofType as RoofType,
    roofTypeOther,
    description,
    desiredDate,
    isUrgent: isChecked(data.isUrgent),
    photos,
  }
}
