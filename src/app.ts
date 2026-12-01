// Збирає застосунок. Тести створюють його з базою в пам'яті, сервер - з файлом data/dakhservis.db.
import express from 'express'
import { config } from './config.ts'
import { initDb } from './db/connect.ts'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.ts'

export interface AppOptions {
  dbFile?: string
}

export function createApp(options: AppOptions = {}) {
  initDb(options.dbFile ?? config.dbFile)

  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '100kb' }))

  app.use('/api', notFoundHandler)
  app.use(express.static(config.publicDir))
  app.use(errorHandler)
  return app
}
