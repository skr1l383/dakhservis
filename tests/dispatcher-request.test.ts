import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { getDb } from '../src/db/connect.ts'
import { MINIMAL_JPEG } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
let dispatcher: Awaited<ReturnType<typeof loginAs>>

// Вівторок 01.12.2026, 10:00 за Києвом
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
  dispatcher = await loginAs(app, 'dispatcher')
})

const callForm = (): Record<string, string> => ({
  clientName: 'Марія Коваль',
  phone: '050 111 22 33',
  address: 'Бровари, вул. Київська, 12',
  roofType: 'profiled_sheet',
  description: 'Клієнтка дзвонила: тече над складом після зливи',
  desiredDate: '2026-12-03',
  consent: 'on',
})

function submit(agent: typeof dispatcher, fields: Record<string, string>, photos: Buffer[] = []) {
  const req = agent.post('/api/dispatcher/requests')
  for (const [key, value] of Object.entries(fields)) req.field(key, value)
  photos.forEach((bytes, i) => req.attach('photos', bytes, { filename: `${i}.jpg`, contentType: 'image/jpeg' }))
  return req
}

type Row = Record<string, unknown>
const requests = () => getDb().prepare('SELECT * FROM requests').all() as Row[]
const dispatcherId = () => (getDb().prepare("SELECT id FROM users WHERE login = 'dispatcher'").get() as { id: number }).id
const fieldsOf = (res: request.Response) => res.body.error.details.map((d: { field: string }) => d.field)

describe('US-4: диспетчер створює заявку за дзвінком', () => {
  it('AC-4.1: ті самі поля, що в клієнта → 201 і номер, щоб продиктувати клієнту', async () => {
    const res = await submit(dispatcher, callForm())

    expect(res.status).toBe(201)
    expect(res.body.data).toEqual({ number: expect.any(Number) })
    expect(requests()[0]).toMatchObject({
      id: res.body.data.number,
      client_name: 'Марія Коваль',
      phone: '+380501112233',
      roof_type: 'profiled_sheet',
      status: 'new',
      consent: 1,
      created_by_user_id: dispatcherId(),
      created_at: '2026-12-01T08:00:00.000Z',
    })
  })

  it('AC-4.1: заявка за дзвінком одразу в списку диспетчера; у картці видно, хто вніс', async () => {
    const res = await submit(dispatcher, { ...callForm(), isUrgent: 'on' })
    const list = await dispatcher.get('/api/dispatcher/requests')
    expect(list.body.data).toEqual([expect.objectContaining({ id: res.body.data.number, status: 'new', isUrgent: true })])

    const card = await dispatcher.get(`/api/dispatcher/requests/${res.body.data.number}`)
    expect(card.body.data.createdByUserId).toBe(dispatcherId())
  })

  it('AC-4.1: фото від клієнта (наприклад, надіслані в месенджер) теж можна додати', async () => {
    const res = await submit(dispatcher, callForm(), [MINIMAL_JPEG, MINIMAL_JPEG])
    expect(res.status).toBe(201)
    const photos = getDb().prepare('SELECT * FROM photos').all() as Row[]
    expect(photos).toHaveLength(2)
    for (const photo of photos) expect(fs.existsSync(path.join(config.uploadsDir, String(photo.id)))).toBe(true)
  })

  it('AC-4.2: порожня форма → 400 з тими самими полями, що в клієнта', async () => {
    const empty = Object.fromEntries(Object.keys(callForm()).map((key) => [key, '']))
    const res = await submit(dispatcher, empty)
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['clientName', 'phone', 'address', 'roofType', 'description', 'desiredDate', 'consent'])
    expect(requests()).toHaveLength(0)
  })

  it.each([
    ['2026-12-01', /завтра/],
    ['2027-01-01', /30 днів/],
    ['2026-12-05', /робочий день/],
  ])('AC-4.2: бажана дата %s → 400 за тими самими правилами (AC-1.5 – AC-1.7)', async (desiredDate, message) => {
    const res = await submit(dispatcher, { ...callForm(), desiredDate })
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['desiredDate'])
    expect(res.body.error.details[0].message).toMatch(message)
  })

  it('AC-4.2: телефон не український → 400 з прикладом (AC-1.12)', async () => {
    const res = await submit(dispatcher, { ...callForm(), phone: '12345' })
    expect(fieldsOf(res)).toEqual(['phone'])
    expect(res.body.error.details[0].message).toContain('+380671234567')
  })

  it('AC-4.2: тип «інше» без уточнення → 400 (AC-1.4)', async () => {
    const res = await submit(dispatcher, { ...callForm(), roofType: 'other' })
    expect(fieldsOf(res)).toEqual(['roofTypeOther'])
  })

  it('AC-4.2: 6 фото → 400 з полем photos (AC-1.9)', async () => {
    const res = await submit(dispatcher, callForm(), Array.from({ length: 6 }, () => MINIMAL_JPEG))
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['photos'])
  })

  it('AC-4.3: клієнт знаходить заявку, внесену диспетчером, за номером і своїм телефоном', async () => {
    const created = await submit(dispatcher, callForm())
    const status = await request(app)
      .post('/api/requests/status')
      .send({ number: created.body.data.number, phone: '+380501112233' })
    expect(status.status).toBe(200)
    expect(status.body.data).toMatchObject({ statusText: 'Прийнята', address: 'Бровари, вул. Київська, 12' })
  })

  it('AC-4.4: без галочки згоди → 400 з полем consent «спершу запитайте згоду клієнта», заявка не створена', async () => {
    const form = callForm()
    delete form.consent
    const res = await submit(dispatcher, form)

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['consent'])
    expect(res.body.error.details[0].message).toMatch(/запитайте згоду клієнта/i)
    expect(requests()).toHaveLength(0)
  })

  it('AC-12.4: інспектор не може внести заявку як диспетчер', async () => {
    const inspector = await loginAs(app, 'inspector1')
    const res = await submit(inspector, callForm())
    expect(res.status).toBe(403)
    expect(requests()).toHaveLength(0)
  })

  it('AC-12.3: без входу заявку через диспетчерський маршрут не внести', async () => {
    const res = await request(app).post('/api/dispatcher/requests').send({ ...callForm(), consent: true })
    expect(res.status).toBe(401)
    expect(requests()).toHaveLength(0)
  })
})

describe('T-07: сторінка «Нова заявка за дзвінком»', () => {
  it('AC-4.1: диспетчер відкриває сторінку; форма надсилає на /api/dispatcher/requests', async () => {
    const page = await dispatcher.get('/staff/new-request.html')
    expect(page.status).toBe(200)
    expect(page.text).toMatch(/<form[^>]*id="request-form"[^>]*data-endpoint="\/api\/dispatcher\/requests"/)
    expect(page.text).toContain('/js/pages/client-form.js')
  })

  it.each([
    'clientName',
    'phone',
    'address',
    'roofType',
    'roofTypeOther',
    'description',
    'desiredDate',
    'isUrgent',
    'consent',
    'photos',
  ])('AC-4.1: на сторінці є поле %s і місце для його помилки', async (field) => {
    const page = await dispatcher.get('/staff/new-request.html')
    expect(page.text).toMatch(new RegExp(`name="${field}"`))
    expect(page.text).toContain(`data-error-for="${field}"`)
  })

  it('AC-4.1: зі списку заявок є кнопка «Нова заявка за дзвінком»', async () => {
    const page = await dispatcher.get('/staff/dispatcher.html')
    expect(page.text).toContain('href="/staff/new-request.html"')
  })

  it('AC-12.3 / AC-12.4: сторінку бачить лише диспетчер', async () => {
    expect((await request(app).get('/staff/new-request.html')).status).toBe(302)
    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/staff/new-request.html')).status).toBe(403)
  })
})
