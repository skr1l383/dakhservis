import { Router } from 'express'
import * as dispatcherRequestController from '../controllers/dispatcherRequestController.ts'
import * as inspectorController from '../controllers/inspectorController.ts'

// Усі маршрути диспетчера: /api/dispatcher/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const dispatcherRoutes = Router()

dispatcherRoutes.get('/inspectors', inspectorController.list)
dispatcherRoutes.get('/requests', dispatcherRequestController.list)
dispatcherRoutes.get('/requests/:id', dispatcherRequestController.getById)
dispatcherRoutes.put('/requests/:id/assignment', dispatcherRequestController.assign)
