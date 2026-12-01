import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { getDb } from '../src/db/connect.ts'
import { seedUsers } from '../src/db/seed.ts'
import { createTestApp } from './helpers.ts'

const countByRole = () =>
  getDb().prepare('SELECT role, COUNT(*) AS n FROM users GROUP BY role ORDER BY role').all()

describe('T-01: каркас і база', () => {
  it('AC-12.1: після seed заведено 1 диспетчера і 3 інспекторів', async () => {
    await createTestApp()
    expect(countByRole()).toEqual([
      { role: 'dispatcher', n: 1 },
      { role: 'inspector', n: 3 },
    ])
  })

  it('AC-12.1: повторний seed не дублює акаунти', async () => {
    await createTestApp()
    await seedUsers()
    expect(countByRole()).toEqual([
      { role: 'dispatcher', n: 1 },
      { role: 'inspector', n: 3 },
    ])
  })

  it('AC-12.1: паролі зберігаються лише як хеш', async () => {
    await createTestApp()
    const rows = getDb().prepare('SELECT password_hash FROM users').all() as { password_hash: string }[]
    for (const row of rows) expect(row.password_hash).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/)
  })

  it('невідомий шлях API → 404 у єдиному форматі помилки (основа для AC-2.3)', async () => {
    const app = await createTestApp()
    const res = await request(app).get('/api/nothing-here')
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('NOT_FOUND')
  })

  it('зламаний JSON → 400 VALIDATION, а не 500 (основа для AC-1.2)', async () => {
    const app = await createTestApp()
    const res = await request(app).post('/api/nothing-here').set('Content-Type', 'application/json').send('{oops')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
  })
})
