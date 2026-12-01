import { createApp } from '../src/app.ts'
import { seedUsers } from '../src/db/seed.ts'

/** Застосунок з чистою базою в пам'яті і заведеними акаунтами працівників. */
export async function createTestApp() {
  const app = createApp({ dbFile: ':memory:' })
  await seedUsers()
  return app
}
