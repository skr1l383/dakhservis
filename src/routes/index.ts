import { Router } from 'express'
import { ROLE } from '../constants.ts'
import { authenticate } from '../middleware/authenticate.ts'
import { notFoundHandler } from '../middleware/errorHandler.ts'
import { requireRole } from '../middleware/requireRole.ts'
import { authRoutes } from './authRoutes.ts'
import { dispatcherRoutes } from './dispatcherRoutes.ts'
import { inspectorRoutes } from './inspectorRoutes.ts'
import { photoRoutes } from './photoRoutes.ts'
import { requestRoutes } from './requestRoutes.ts'

export const apiRoutes = Router()

apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/requests', requestRoutes)
// Перевірка входу і ролі стоїть на всій групі: новий маршрут не може випадково лишитися без неї
apiRoutes.use('/dispatcher', authenticate, requireRole(ROLE.DISPATCHER), dispatcherRoutes)
apiRoutes.use('/inspector', authenticate, requireRole(ROLE.INSPECTOR), inspectorRoutes)
apiRoutes.use('/photos', authenticate, photoRoutes)
apiRoutes.use(notFoundHandler)
