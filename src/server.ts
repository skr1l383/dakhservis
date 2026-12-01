// Точка входу: npm start. Перед першим запуском: npm run seed.
import { createApp } from './app.ts'
import { config } from './config.ts'
import { closeDb } from './db/connect.ts'

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`ДахСервіс працює: http://localhost:${config.port}`)
})

function shutdown() {
  server.close(() => {
    closeDb()
    process.exit(0)
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
