import request from 'supertest'
import type { Express } from 'express'
import { afterEach } from 'vitest'
import { createApp } from '../src/app.ts'
import { SEED_PASSWORD, seedUsers } from '../src/db/seed.ts'
import { resetClock, setClock } from '../src/utils/clock.ts'

afterEach(() => resetClock())

/** Застосунок з чистою базою в пам'яті і заведеними акаунтами працівників. */
export async function createTestApp() {
  const app = createApp({ dbFile: ':memory:' })
  await seedUsers()
  return app
}

/** Фіксує «зараз» для сервера, наприклад '2026-12-01T10:00:00+02:00'. */
export function setNow(iso: string) {
  setClock(() => new Date(iso))
}

/** Агент supertest, що вже увійшов як dispatcher, inspector1, inspector2 або inspector3. */
export async function loginAs(app: Express, login: string) {
  const agent = request.agent(app)
  const res = await agent.post('/api/auth/login').send({ login, password: SEED_PASSWORD })
  if (res.status !== 200) throw new Error(`Не вдалося увійти як ${login}: ${res.status}`)
  return agent
}
