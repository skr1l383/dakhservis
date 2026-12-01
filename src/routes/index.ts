import { Router } from 'express'
import { ROLE } from '../constants.ts'
import { authenticate } from '../middleware/authenticate.ts'
import { notFoundHandler } from '../middleware/errorHandler.ts'
import { requireRole } from '../middleware/requireRole.ts'
import { authRoutes } from './authRoutes.ts'

// Маршрути диспетчера та інспектора додаються в ці групи, а перевірка входу і ролі стоїть на
// всій групі: новий маршрут не може випадково лишитися без неї.
export const dispatcherRoutes = Router()
export const inspectorRoutes = Router()

export const apiRoutes = Router()

apiRoutes.use('/auth', authRoutes)
apiRoutes.use('/dispatcher', authenticate, requireRole(ROLE.DISPATCHER), dispatcherRoutes)
apiRoutes.use('/inspector', authenticate, requireRole(ROLE.INSPECTOR), inspectorRoutes)
apiRoutes.use(notFoundHandler)
