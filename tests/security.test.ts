// T-19: діри, знайдені під час перевірки коду (plan.md «Безпека»). Кожен тест спершу падав.
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { SEED_PASSWORD } from '../src/db/seed.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-02T10:00:00+02:00')
})

const BYPASS_URLS = [
  '/%73taff/dispatcher.html',
  '/staff%2Fdispatcher.html',
  '/STAFF%2fDISPATCHER.HTML',
  '//staff/dispatcher.html',
  '/./staff/dispatcher.html',
  '/x/../staff/dispatcher.html',
  '/%2e/staff/dispatcher.html',
  '/staff/./dispatcher.html',
  '/staff//dispatcher.html',
  '/staff%5Cdispatcher.html',
  '/%73taff/inspector.html',
  '/%73taff/new-request.html',
]

describe('AC-12.3: сторінки працівників не відкриваються в обхід перевірки', () => {
  it.each(BYPASS_URLS)('AC-12.3: «%s» без входу не віддає сторінку працівника', async (url) => {
    const res = await request(app).get(url)
    expect([302, 400, 404]).toContain(res.status)
    expect(res.text).not.toContain('<!doctype html>')
  })

  it('AC-12.4: інспектор не відкриває сторінку диспетчера і через закодовану адресу', async () => {
    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/%73taff/dispatcher.html')).status).toBe(403)
    expect((await inspector.get('/staff%2Fnew-request.html')).status).toBe(403)
  })

  it('AC-12.1: диспетчер відкриває свою сторінку за будь-яким записом адреси', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get('/%73taff/dispatcher.html')
    expect(res.status).toBe(200)
    expect(res.text).toContain('id="requests-list"')
  })

  it.each(['/', '/status.html', '/login.html', '/css/style.css', '/js/api.js', '/img/icon.svg', '/manifest.webmanifest'])(
    'AC-1.1: відкриті файли «%s» віддаються як раніше',
    async (url) => {
      expect((await request(app).get(url)).status).toBe(200)
    },
  )
})

describe('Зламані й завеликі запити дають зрозумілу помилку, а не 500', () => {
  it('AC-1.2: форма з фото без межі (boundary) → 400', async () => {
    const res = await request(app).post('/api/requests').set('Content-Type', 'multipart/form-data').send('xxx')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
  })

  it('AC-1.2: обірвана форма з фото → 400', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Content-Type', 'multipart/form-data; boundary=abc')
      .send('--abc\r\nContent-Disposition: form-data; name="clientName"\r\n\r\nІва')
    expect(res.status).toBe(400)
  })

  it('AC-1.2: JSON понад 100 КБ → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app)
      .post('/api/requests/status')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ number: 1, phone: 'x'.repeat(200_000) }))
    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('AC-1.2: невідоме кодування тіла → 415', async () => {
    const res = await request(app)
      .post('/api/requests/status')
      .set('Content-Type', 'application/json; charset=koi8-r')
      .send('{}')
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('AC-1.2: понад 30 текстових полів у формі → 400 з полем body', async () => {
    const req = request(app).post('/api/requests')
    for (let i = 0; i < 31; i++) req.field(`f${i}`, 'x')
    const res = await req
    expect(res.status).toBe(400)
    expect(res.body.error.details).toEqual([{ field: 'body', message: expect.any(String) }])
  })

  it('AC-1.2: текстове поле понад 16 КБ → 400 з полем body, а не «помилка фото»', async () => {
    const res = await request(app).post('/api/requests').field('description', 'я'.repeat(10_000))
    expect(res.status).toBe(400)
    expect(res.body.error.details).toEqual([{ field: 'body', message: expect.any(String) }])
  })

  it('AC-5.5: повторений параметр фільтра → 400, а не мовчки «усі»', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get('/api/dispatcher/requests?status=new&status=cancelled')
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].field).toBe('status')
  })
})

describe('Захисні заголовки', () => {
  it('AC-12.4 / AC-12.5: сторінки не можна вбудувати в чужий сайт, скрипти лише з нашого сервера', async () => {
    for (const url of ['/', '/login.html']) {
      const res = await request(app).get(url)
      const csp = String(res.headers['content-security-policy'])
      expect(csp, url).toContain("frame-ancestors 'none'")
      expect(csp, url).toContain("script-src 'self'")
      expect(csp, url).toContain("object-src 'none'")
      expect(res.headers['x-frame-options'], url).toBe('DENY')
      expect(res.headers['x-content-type-options'], url).toBe('nosniff')
      expect(res.headers['referrer-policy'], url).toBe('same-origin')
    }
  })

  it('AC-2.2: відповіді API з персональними даними не кешуються', async () => {
    const res = await request(app).post('/api/requests/status').send({ number: 1, phone: '0671234567' })
    expect(res.headers['cache-control']).toBe('no-store')
  })

  it('AC-12.4: на сторінках немає вбудованих скриптів (інакше CSP їх заблокує)', async () => {
    const pages: string[] = []
    for (const url of ['/', '/status.html', '/login.html']) pages.push((await request(app).get(url)).text)
    const dispatcher = await loginAs(app, 'dispatcher')
    for (const url of ['/staff/dispatcher.html', '/staff/new-request.html']) pages.push((await dispatcher.get(url)).text)
    pages.push((await (await loginAs(app, 'inspector1')).get('/staff/inspector.html')).text)
    for (const html of pages) expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/)
  })
})

describe('AC-12.7: обмеження невдалих спроб входу (Р-10)', () => {
  const login = (password: string, who = 'dispatcher') =>
    request(app).post('/api/auth/login').send({ login: who, password })

  it('AC-12.7: після 10 невдалих спроб вхід блокується навіть з правильним паролем', async () => {
    for (let i = 0; i < 10; i++) expect((await login('wrong')).status).toBe(401)

    const res = await login(SEED_PASSWORD)
    expect(res.status).toBe(429)
    expect(res.body.error.code).toBe('TOO_MANY_ATTEMPTS')
    expect(res.body.error.message).toBe('Забагато невдалих спроб входу, спробуйте через 15 хвилин')
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(15 * 60)
  })

  it('AC-12.7: 9 невдалих спроб ще не блокують', async () => {
    for (let i = 0; i < 9; i++) await login('wrong')
    expect((await login(SEED_PASSWORD)).status).toBe(200)
  })

  it('AC-12.7: вдалий вхід скидає лічильник', async () => {
    for (let i = 0; i < 9; i++) await login('wrong')
    await login(SEED_PASSWORD)
    for (let i = 0; i < 9; i++) await login('wrong')
    expect((await login(SEED_PASSWORD)).status).toBe(200)
  })

  it('AC-12.7: блокування стосується лише цього логіна, інші працівники входять', async () => {
    for (let i = 0; i < 10; i++) await login('wrong')
    expect((await login(SEED_PASSWORD, 'inspector1')).status).toBe(200)
  })

  it('AC-12.7: через 15 хвилин вхід знову можливий', async () => {
    for (let i = 0; i < 10; i++) await login('wrong')
    setNow('2026-12-02T10:14:00+02:00')
    expect((await login(SEED_PASSWORD)).status).toBe(429)
    setNow('2026-12-02T10:15:01+02:00')
    expect((await login(SEED_PASSWORD)).status).toBe(200)
  })
})
