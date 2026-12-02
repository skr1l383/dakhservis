import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { getUserIdByLogin, insertPhoto, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

// Вівторок 01.12.2026, 10:00 за Києвом
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
})

const PHONE = '+380671234567'

const lookup = (number: unknown, phone: unknown) => request(app).post('/api/requests/status').send({ number, phone })

const fieldsOf = (res: request.Response) => res.body.error.details.map((d: { field: string }) => d.field)

describe('US-2: клієнт дивиться статус заявки', () => {
  it('AC-2.1: заявка «Нова» → «Прийнята» і дані заявки', async () => {
    const id = insertRequest({ phone: PHONE, address: 'Київ, вул. Садова, 1', desired_date: '2026-12-03' })
    const res = await lookup(id, PHONE)

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({
      number: id,
      status: 'new',
      statusText: 'Прийнята',
      createdAt: '2026-12-01T09:00:00.000Z',
      address: 'Київ, вул. Садова, 1',
      roofType: 'slate',
      roofTypeOther: null,
      desiredDate: '2026-12-03',
      inspectionDate: null,
      result: null,
      cancelReason: null,
      canCancel: true,
    })
  })

  it('AC-2.1: заявка «Призначена» → «Призначено огляд на <дата>»', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'assigned',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-05',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data).toMatchObject({
      status: 'assigned',
      statusText: 'Призначено огляд на 05.12.2026',
      inspectionDate: '2026-12-05',
      canCancel: true,
    })
  })

  it('AC-2.1: заявка «Огляд проведено» → висновок і коментар інспектора, скасувати не можна', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-01',
      needs_repair: 1,
      result_comment: 'Пошкоджено 4 листи шиферу над кухнею',
      result_at: '2026-12-01T12:00:00.000Z',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data).toMatchObject({
      status: 'inspected',
      statusText: 'Огляд проведено',
      result: { needsRepair: true, comment: 'Пошкоджено 4 листи шиферу над кухнею' },
      canCancel: false,
    })
  })

  it('AC-2.1: висновок «ремонт не потрібен» без коментаря', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector2'),
      inspection_date: '2026-12-01',
      needs_repair: 0,
      result_at: '2026-12-01T12:00:00.000Z',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data.result).toEqual({ needsRepair: false, comment: null })
  })

  it('AC-2.1: заявка, створена через форму, одразу знаходиться за номером і телефоном', async () => {
    const created = await request(app).post('/api/requests').send({
      clientName: 'Іван',
      phone: '067 123 45 67',
      address: 'Київ',
      roofType: 'other',
      roofTypeOther: 'Черепиця',
      description: 'Тече',
      desiredDate: '2026-12-03',
      consent: true,
    })
    const res = await lookup(created.body.data.number, '0671234567')
    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ statusText: 'Прийнята', roofType: 'other', roofTypeOther: 'Черепиця' })
  })

  it('AC-2.2: правильний номер, але інший телефон → 404 «Заявку не знайдено» без даних', async () => {
    const id = insertRequest({ phone: PHONE })
    const res = await lookup(id, '+380501112233')

    expect(res.status).toBe(404)
    expect(res.body.error.message).toBe('Заявку не знайдено')
    expect(res.body.data).toBeUndefined()
    expect(JSON.stringify(res.body)).not.toContain('Садова')
  })

  it('AC-2.3: заявки з таким номером немає → те саме повідомлення, що й для чужого телефону', async () => {
    const id = insertRequest({ phone: PHONE })
    const wrongPhone = await lookup(id, '+380501112233')
    const noSuchNumber = await lookup(id + 100, PHONE)

    expect(noSuchNumber.status).toBe(404)
    expect(noSuchNumber.body).toEqual(wrongPhone.body)
  })

  it('AC-2.4: клієнт бачить висновок, але не фото інспектора і не посилання на них', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-01',
      needs_repair: 1,
      result_comment: 'Потрібна заміна',
      result_at: '2026-12-01T12:00:00.000Z',
    })
    const resultPhoto = insertPhoto(id, { kind: 'result' })
    const requestPhoto = insertPhoto(id, { kind: 'request' })

    const res = await lookup(id, PHONE)
    const body = JSON.stringify(res.body)
    expect(body).not.toContain(resultPhoto)
    expect(body).not.toContain(requestPhoto)
    expect(body).not.toContain('/api/photos/')

    // І саме фото без входу не відкрити
    expect((await request(app).get(`/api/photos/${resultPhoto}`)).status).toBe(401)
  })

  it('AC-2.5: диспетчер скасував з причиною → «Скасована» і причина', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'cancelled',
      cancelled_by: 'dispatcher',
      cancel_reason: 'Адреса поза межами області',
      cancelled_at: '2026-12-01T11:00:00.000Z',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data).toMatchObject({
      status: 'cancelled',
      statusText: 'Скасована',
      cancelReason: 'Адреса поза межами області',
      canCancel: false,
    })
  })

  it('AC-2.5: клієнт скасував сам → «Скасована» без причини', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'cancelled',
      cancelled_by: 'client',
      cancelled_at: '2026-12-01T11:00:00.000Z',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data).toMatchObject({ statusText: 'Скасована', cancelReason: null })
  })

  it.each(['067 123 45 67', '0671234567', '+38 (067) 123-45-67', '+380671234567'])(
    'AC-2.6: телефон, записаний як «%s», знаходить заявку',
    async (phone) => {
      const id = insertRequest({ phone: PHONE })
      expect((await lookup(id, phone)).status).toBe(200)
    },
  )

  it.each(['17', '№17', '№ 17', ' 17 '])('AC-2.1: номер «%s» розуміється як 17', async (raw) => {
    for (let i = 0; i < 16; i++) insertRequest({ phone: '+380500000000' })
    const id = insertRequest({ phone: PHONE })
    expect(id).toBe(17)
    expect((await lookup(raw, PHONE)).status).toBe(200)
  })

  it('AC-2.1: порожні номер і телефон → 400 з обома полями', async () => {
    const res = await lookup('', '')
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['number', 'phone'])
  })

  it.each(['abc', '0', '-5', '1.5'])('AC-2.1: номер «%s» → 400 з полем number', async (raw) => {
    const res = await lookup(raw, PHONE)
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['number'])
  })

  it('AC-2.6: телефон не схожий на український → 400 з полем phone', async () => {
    const res = await lookup('1', '12345')
    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['phone'])
  })

  it('AC-2.1: клієнт не отримує імені інспектора, коментаря «не відбувся» та інших внутрішніх полів', async () => {
    const id = insertRequest({
      phone: PHONE,
      client_name: 'Іван',
      description: 'Тече',
      missed_comment: 'Клієнта не було вдома',
      missed_at: '2026-11-30T10:00:00.000Z',
    })
    const body = JSON.stringify((await lookup(id, PHONE)).body)
    expect(body).not.toContain('Клієнта не було вдома')
    expect(body).not.toContain('Інспектор')
    expect(body).not.toMatch(/inspector_?id|missed|corrected|created_by/i)
  })
})

describe('AC-10.4 і AC-11.2: що бачить клієнт після змін працівників', () => {
  it('AC-10.4: огляд не відбувся → клієнт знову бачить «Прийнята», після нового призначення - нову дату', async () => {
    const inspectorId = getUserIdByLogin('inspector1')
    const id = insertRequest({ phone: PHONE, status: 'assigned', inspector_id: inspectorId, inspection_date: '2026-12-01' })

    const inspector = await loginAs(app, 'inspector1')
    await inspector.post(`/api/inspector/inspections/${id}/missed`).send({ comment: 'Ворота зачинені' })
    expect((await lookup(id, PHONE)).body.data).toMatchObject({ status: 'new', statusText: 'Прийнята', inspectionDate: null })

    const dispatcher = await loginAs(app, 'dispatcher')
    await dispatcher.put(`/api/dispatcher/requests/${id}/assignment`).send({ inspectorId, date: '2026-12-04' })
    expect((await lookup(id, PHONE)).body.data).toMatchObject({ statusText: 'Призначено огляд на 04.12.2026' })
  })

  it('AC-11.2: виправлений результат клієнт бачить як звичайний, без позначки про виправлення', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-01',
      needs_repair: 0,
      result_comment: 'Виправлений коментар',
      result_at: '2026-12-01T12:00:00.000Z',
      result_corrected_at: '2026-12-01T15:00:00.000Z',
    })
    const res = await lookup(id, PHONE)
    expect(res.body.data.result).toEqual({ needsRepair: false, comment: 'Виправлений коментар' })
    // Ні поля про виправлення, ні його часу
    expect(JSON.stringify(res.body)).not.toMatch(/corrected/i)
    expect(JSON.stringify(res.body)).not.toContain('2026-12-01T15:00')
  })
})
