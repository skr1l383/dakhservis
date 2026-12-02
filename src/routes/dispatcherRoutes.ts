import { Router } from 'express'
import { MAX_REQUEST_PHOTOS } from '../constants.ts'
import * as dispatcherRequestController from '../controllers/dispatcherRequestController.ts'
import * as inspectorController from '../controllers/inspectorController.ts'
import * as requestController from '../controllers/requestController.ts'
import { uploadPhotos } from '../middleware/upload.ts'

// Усі маршрути диспетчера: /api/dispatcher/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const dispatcherRoutes = Router()

dispatcherRoutes.get('/inspectors', inspectorController.list)
dispatcherRoutes.get('/requests', dispatcherRequestController.list)
dispatcherRoutes.post('/requests', uploadPhotos(MAX_REQUEST_PHOTOS), requestController.createByDispatcher)
dispatcherRoutes.get('/requests/:id', dispatcherRequestController.getById)
dispatcherRoutes.put('/requests/:id/assignment', dispatcherRequestController.assign)
dispatcherRoutes.post('/requests/:id/cancel', dispatcherRequestController.cancel)
dispatcherRoutes.put('/requests/:id/urgent', dispatcherRequestController.setUrgent)
dispatcherRoutes.put('/requests/:id/result', dispatcherRequestController.correctResult)
