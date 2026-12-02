import { Router } from 'express'
import { MAX_REQUEST_PHOTOS } from '../constants.ts'
import * as requestController from '../controllers/requestController.ts'
import { uploadPhotos } from '../middleware/upload.ts'

// Маршрути клієнта: /api/requests/... Входу немає, тому тут лише те, що клієнту дозволено
// без нього: подати заявку, а згодом (T-05, T-06) дізнатися статус і скасувати за номером і телефоном.
export const requestRoutes = Router()

requestRoutes.post('/', uploadPhotos(MAX_REQUEST_PHOTOS), requestController.create)
