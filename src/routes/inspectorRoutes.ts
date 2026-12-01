import { Router } from 'express'

// Усі маршрути інспектора: /api/inspector/... Вхід і роль уже перевірені на всій групі
// (див. routes/index.ts), тут лише шлях, upload за потреби і контролер.
export const inspectorRoutes = Router()
