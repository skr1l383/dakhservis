import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { getDb } from '../src/db/connect.ts'
import { getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

// Вівторок 01.12.2026, 10:00 за Києвом
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
})

const PHONE = '+380671234567'

const cancel = (number: unknown, phone: unknown, extra: Record<string, unknown> = {}) =>
  request(app).post('/api/requests/cancel').send({ number, phone, ...extra })

const row = (id: number) => getDb().prepare('SELECT * FROM requests WHERE id = ?').get(id) as Record<string, unknown>

const assigned = (overrides: Record<string, unknown> = {}) =>
  insertRequest({
    phone: PHONE,
    status: 'assigned',
    inspector_id: getUserIdByLogin('inspector1'),
    inspection_date: '2026-12-03',
    ...overrides,
  })

describe('US-3: клієнт скасовує заявку', () => {
  it('AC-3.1: заявка «Нова» → «Скасована», клієнт одразу бачить новий статус', async () => {
    const id = insertRequest({ phone: PHONE })
    const res = await cancel(id, '067 123 45 67')

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      number: id,
      status: 'cancelled',
      statusText: 'Скасована',
      cancelReason: null,
      canCancel: false,
    })
    expect(row(id)).toMatchObject({
      status: 'cancelled',
      cancelled_by: 'client',
      cancel_reason: null,
      cancelled_at: '2026-12-01T08:00:00.000Z',
    })
  })

  it('AC-3.1: після скасування статус за номером і телефоном - «Скасована»', async () => {
    const id = insertRequest({ phone: PHONE })
    await cancel(id, PHONE)
    const status = await request(app).post('/api/requests/status').send({ number: id, phone: PHONE })
    expect(status.body.data).toMatchObject({ statusText: 'Скасована', cancelReason: null })
  })

  it('AC-3.1: заявку «Призначена» теж можна скасувати; огляд зникає в інспектора', async () => {
    const id = assigned()
    const res = await cancel(id, PHONE)

    expect(res.status).toBe(200)
    expect(row(id)).toMatchObject({ status: 'cancelled', inspector_id: null, inspection_date: null })

    const inspector = await loginAs(app, 'inspector1')
    const list = await inspector.get('/api/inspector/inspections?date=2026-12-03')
    expect(list.body.data).toEqual([])
    expect((await inspector.get(`/api/inspector/inspections/${id}`)).status).toBe(404)
  })

  it('AC-3.1: скасований огляд звільняє місце в ліміті 4 на день', async () => {
    const inspectorId = getUserIdByLogin('inspector1')
    const ids = [assigned(), assigned(), assigned(), assigned()]
    const fifth = insertRequest()
    const dispatcher = await loginAs(app, 'dispatcher')

    const before = await dispatcher.put(`/api/dispatcher/requests/${fifth}/assignment`).send({ inspectorId, date: '2026-12-03' })
    expect(before.status).toBe(409)

    await cancel(ids[0], PHONE)
    const after = await dispatcher.put(`/api/dispatcher/requests/${fifth}/assignment`).send({ inspectorId, date: '2026-12-03' })
    expect(after.status).toBe(200)
  })

  it('AC-3.1: причину клієнт не вказує; навіть якщо вона прийшла, не зберігається (Р-5)', async () => {
    const id = insertRequest({ phone: PHONE })
    const res = await cancel(id, PHONE, { reason: 'Передумав' })
    expect(res.body.data.cancelReason).toBeNull()
    expect(row(id).cancel_reason).toBeNull()
  })

  it('AC-3.2: огляд уже проведено → 409 WRONG_STATUS, заявка не змінилась', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-01',
      needs_repair: 0,
      result_at: '2026-12-01T09:00:00.000Z',
    })
    const res = await cancel(id, PHONE)

    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('WRONG_STATUS')
    expect(res.body.error.message).toMatch(/огляд уже проведено/i)
    expect(row(id)).toMatchObject({ status: 'inspected', cancelled_by: null })
  })

  it('AC-3.2: уже скасовану заявку повторно скасувати не можна → 409', async () => {
    const id = insertRequest({
      phone: PHONE,
      status: 'cancelled',
      cancelled_by: 'dispatcher',
      cancel_reason: 'Дубль',
      cancelled_at: '2026-11-30T10:00:00.000Z',
    })
    const res = await cancel(id, PHONE)

    expect(res.status).toBe(409)
    expect(res.body.error.message).toMatch(/вже скасовано/i)
    // Скасування диспетчером з причиною лишилося як було
    expect(row(id)).toMatchObject({ cancelled_by: 'dispatcher', cancel_reason: 'Дубль' })
  })

  it('AC-3.1 / AC-2.2: чужий телефон → 404 «Заявку не знайдено», заявка не скасована', async () => {
    const id = insertRequest({ phone: PHONE })
    const res = await cancel(id, '+380501112233')

    expect(res.status).toBe(404)
    expect(res.body.error.message).toBe('Заявку не знайдено')
    expect(row(id).status).toBe('new')
  })

  it('AC-3.1 / AC-2.3: неіснуючий номер → 404 з тим самим текстом', async () => {
    const res = await cancel(999, PHONE)
    expect(res.status).toBe(404)
    expect(res.body.error.message).toBe('Заявку не знайдено')
  })

  it('AC-3.1: порожні номер і телефон → 400 з обома полями', async () => {
    const res = await cancel('', '')
    expect(res.status).toBe(400)
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual(['number', 'phone'])
  })

  it('AC-3.3: диспетчер бачить у списку і в картці, що заявку скасував клієнт', async () => {
    const id = insertRequest({ phone: PHONE })
    await cancel(id, PHONE)
    const dispatcher = await loginAs(app, 'dispatcher')

    const list = await dispatcher.get('/api/dispatcher/requests')
    expect(list.body.data).toEqual([expect.objectContaining({ id, status: 'cancelled', cancelledBy: 'client' })])

    const card = await dispatcher.get(`/api/dispatcher/requests/${id}`)
    expect(card.body.data).toMatchObject({ status: 'cancelled', cancelledBy: 'client', cancelReason: null })
  })
})
