import { Router } from 'express'
import * as inspectorInspectionController from '../controllers/inspectorInspectionController.ts'

// Усі маршрути інспектора: /api/inspector/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const inspectorRoutes = Router()

inspectorRoutes.get('/inspections', inspectorInspectionController.list)
inspectorRoutes.get('/inspections/:id', inspectorInspectionController.getById)
