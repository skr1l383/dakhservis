import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { SEED_PASSWORD } from '../src/db/seed.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
beforeEach(async () => {
  app = await createTestApp()
})

describe('US-12: вхід працівників', () => {
  it('AC-12.1: диспетчер з правильним паролем входить і отримує адресу списку заявок', async () => {
    const res = await request(app).post('/api/auth/login').send({ login: 'dispatcher', password: SEED_PASSWORD })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ role: 'dispatcher', home: '/staff/dispatcher.html' })
    expect(res.headers['set-cookie']?.[0]).toMatch(/^ds_session=.+HttpOnly/i)
  })

  it('AC-12.1: інспектор з правильним паролем входить і отримує адресу своїх оглядів', async () => {
    const res = await request(app).post('/api/auth/login').send({ login: 'inspector2', password: SEED_PASSWORD })
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ role: 'inspector', home: '/staff/inspector.html', name: 'Інспектор 2' })
  })

  it('AC-12.1: після входу диспетчер відкриває свою сторінку, інспектор свою', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    const page = await dispatcher.get('/staff/dispatcher.html')
    expect(page.status).toBe(200)
    expect(page.headers['content-type']).toMatch(/html/)

    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/staff/inspector.html')).status).toBe(200)
  })

  it('AC-12.1: /api/auth/me каже, хто увійшов', async () => {
    const agent = await loginAs(app, 'inspector3')
    const res = await agent.get('/api/auth/me')
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ login: 'inspector3', role: 'inspector', name: 'Інспектор 3' })
  })

  it('AC-12.2: неправильний пароль → 401 «Неправильний логін або пароль» без cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({ login: 'dispatcher', password: 'wrong' })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('Неправильний логін або пароль')
    expect(res.headers['set-cookie']).toBeUndefined()
  })

  it('AC-12.2: неіснуючий логін → те саме повідомлення, що й для пароля', async () => {
    const res = await request(app).post('/api/auth/login').send({ login: 'nobody', password: SEED_PASSWORD })
    expect(res.status).toBe(401)
    expect(res.body.error.message).toBe('Неправильний логін або пароль')
  })

  it('AC-12.2: порожні логін і пароль → 400 з обома полями', async () => {
    const res = await request(app).post('/api/auth/login').send({ login: '  ', password: '' })
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['login', 'password'])
  })
})

describe('US-12: доступ без входу', () => {
  it('AC-12.3: без входу API працівників → 401', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401)
    expect((await request(app).get('/api/dispatcher/requests')).status).toBe(401)
    expect((await request(app).put('/api/dispatcher/requests/1/assignment').send({})).status).toBe(401)
    expect((await request(app).get('/api/inspector/inspections')).status).toBe(401)
    expect((await request(app).post('/api/inspector/inspections/1/result').send({})).status).toBe(401)
  })

  it('AC-12.3: без входу сторінки працівників переадресовують на вхід', async () => {
    for (const page of ['/staff/dispatcher.html', '/staff/inspector.html']) {
      const res = await request(app).get(page)
      expect(res.status).toBe(302)
      expect(res.headers.location).toBe('/login.html')
    }
  })

  it('AC-12.3: інший регістр в адресі не обходить перевірку', async () => {
    const res = await request(app).get('/STAFF/Dispatcher.HTML')
    expect(res.status).toBe(302)
    expect(res.headers.location).toBe('/login.html')
  })

  it('AC-12.3: вигаданий токен у cookie не пускає', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'ds_session=made-up-token')
    expect(res.status).toBe(401)
  })

  it('AC-12.3: через 12 годин після входу сесія завершується', async () => {
    setNow('2026-12-01T08:00:00+02:00')
    const agent = await loginAs(app, 'dispatcher')
    setNow('2026-12-01T19:59:00+02:00')
    expect((await agent.get('/api/auth/me')).status).toBe(200)
    setNow('2026-12-01T20:01:00+02:00')
    expect((await agent.get('/api/auth/me')).status).toBe(401)
  })

  it('AC-12.3: відкриті сторінки клієнта і вхід працюють без входу', async () => {
    expect((await request(app).get('/login.html')).status).toBe(200)
  })
})

describe('US-12: розмежування ролей', () => {
  it('AC-12.4: інспектор не може виконати дії диспетчера → 403', async () => {
    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/api/dispatcher/requests')).status).toBe(403)
    expect((await inspector.post('/api/dispatcher/requests').send({})).status).toBe(403)
    expect((await inspector.put('/api/dispatcher/requests/1/assignment').send({})).status).toBe(403)
    expect((await inspector.post('/api/dispatcher/requests/1/cancel').send({})).status).toBe(403)
    expect((await inspector.put('/api/dispatcher/requests/1/urgent').send({})).status).toBe(403)
    expect((await inspector.put('/api/dispatcher/requests/1/result').send({})).status).toBe(403)
  })

  it('AC-12.4: інспектор не відкриває сторінку диспетчера', async () => {
    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/staff/dispatcher.html')).status).toBe(403)
  })

  it('AC-12.5: диспетчер не може внести результат як інспектор → 403', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    expect((await dispatcher.post('/api/inspector/inspections/1/result').send({})).status).toBe(403)
    expect((await dispatcher.post('/api/inspector/inspections/1/missed').send({})).status).toBe(403)
    expect((await dispatcher.get('/staff/inspector.html')).status).toBe(403)
  })
})

describe('US-12: вихід', () => {
  it('AC-12.6: після «Вийти» сеанс завершено і сторінки знову вимагають входу', async () => {
    const agent = await loginAs(app, 'dispatcher')
    const res = await agent.post('/api/auth/logout')
    expect(res.status).toBe(204)
    expect((await agent.get('/api/auth/me')).status).toBe(401)
    expect((await agent.get('/staff/dispatcher.html')).status).toBe(302)
  })

  it('AC-12.6: старий токен після виходу не працює, навіть якщо його зберегли', async () => {
    const login = await request(app).post('/api/auth/login').send({ login: 'dispatcher', password: SEED_PASSWORD })
    const cookie = login.headers['set-cookie']![0]!.split(';')[0]!
    await request(app).post('/api/auth/logout').set('Cookie', cookie)
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401)
  })
})
