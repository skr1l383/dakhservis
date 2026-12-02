// Створення заявки. Ним користуються клієнт (T-03, createdByUserId = null) і диспетчер за
// дзвінком (T-07, createdByUserId = id диспетчера): поля й правила однакові (AC-4.2).
import { PHOTO_KIND } from '../constants.ts'
import { insertNewRequest } from '../models/requestModel.ts'
import { now } from '../utils/clock.ts'
import { parseNewRequest } from '../validators/requestValidators.ts'
import { persistWithPhotos } from './photoStorage.ts'

export function createRequest(body: unknown, files: unknown, createdByUserId: number | null): { number: number } {
  const input = parseNewRequest(body, files)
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
