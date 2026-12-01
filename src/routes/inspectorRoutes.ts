import { Router } from 'express'
import { MAX_RESULT_PHOTOS } from '../constants.ts'
import * as inspectorInspectionController from '../controllers/inspectorInspectionController.ts'
import { uploadPhotos } from '../middleware/upload.ts'

// Усі маршрути інспектора: /api/inspector/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const inspectorRoutes = Router()

inspectorRoutes.get('/inspections', inspectorInspectionController.list)
inspectorRoutes.get('/inspections/:id', inspectorInspectionController.getById)
inspectorRoutes.post(
  '/inspections/:id/result',
  uploadPhotos(MAX_RESULT_PHOTOS),
  inspectorInspectionController.submitResult,
)
inspectorRoutes.post('/inspections/:id/missed', inspectorInspectionController.markMissed)
