import { Router } from 'express'

// Усі маршрути диспетчера: /api/dispatcher/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const dispatcherRoutes = Router()
