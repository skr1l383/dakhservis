// Збирає застосунок. Тести створюють його з базою в пам'яті, сервер - з файлом data/dakhservis.db.
import express from 'express'
import { config } from './config.ts'
import { initDb } from './db/connect.ts'
import { errorHandler } from './middleware/errorHandler.ts'
import { noStore, securityHeaders } from './middleware/securityHeaders.ts'
import { apiRoutes } from './routes/index.ts'
import { serveStaffPages } from './routes/staffPages.ts'
import { resetLoginThrottle } from './services/loginThrottle.ts'

export interface AppOptions {
  dbFile?: string
}

export function createApp(options: AppOptions = {}) {
  initDb(options.dbFile ?? config.dbFile)
  resetLoginThrottle()

  const app = express()
  app.disable('x-powered-by')
  app.use(securityHeaders)
  app.use(express.json({ limit: '100kb' }))

  app.use('/api', noStore, apiRoutes)
  serveStaffPages(app)
  app.use(express.static(config.publicDir))
  app.use(errorHandler)
  return app
}
