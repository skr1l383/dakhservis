// Точка входу: npm start (перед першим запуском npm run seed) або npm run demo (демо-база, T-17).
import { createApp } from './app.ts'
import { config } from './config.ts'
import { closeDb } from './db/connect.ts'

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`ДахСервіс працює: http://localhost:${config.port}${config.demo ? ' (ДЕМО-база data/demo)' : ''}`)
})

function shutdown() {
  server.close(() => {
    closeDb()
    process.exit(0)
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
