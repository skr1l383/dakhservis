import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { getDb } from '../src/db/connect.ts'
import { getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
let dispatcher: Awaited<ReturnType<typeof loginAs>>

// Вівторок 01.12.2026, 10:00 за Києвом
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
  dispatcher = await loginAs(app, 'dispatcher')
})

const PHONE = '+380671234567'
const row = (id: number) => getDb().prepare('SELECT * FROM requests WHERE id = ?').get(id) as Record<string, unknown>
const cancel = (id: number | string, body: Record<string, unknown>) =>
  dispatcher.post(`/api/dispatcher/requests/${id}/cancel`).send(body)
const setUrgent = (id: number | string, urgent: unknown) =>
  dispatcher.put(`/api/dispatcher/requests/${id}/urgent`).send({ urgent })
const listIds = async () => ((await dispatcher.get('/api/dispatcher/requests')).body.data as { id: number }[]).map((r) => r.id)

const assigned = () =>
  insertRequest({
    phone: PHONE,
    status: 'assigned',
    inspector_id: getUserIdByLogin('inspector1'),
    inspection_date: '2026-12-03',
  })

describe('US-7: диспетчер скасовує заявку з причиною', () => {
  it('AC-7.1: «Нова» заявка з причиною → «Скасована», у картці видно хто і чому', async () => {
    const id = insertRequest({ phone: PHONE })
    const res = await cancel(id, { reason: '  Адреса поза межами області  ' })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'cancelled',
      cancelledBy: 'dispatcher',
      cancelReason: 'Адреса поза межами області',
    })
    expect(row(id)).toMatchObject({
      status: 'cancelled',
      cancelled_by: 'dispatcher',
      cancel_reason: 'Адреса поза межами області',
      cancelled_at: '2026-12-01T08:00:00.000Z',
    })
  })

  it('AC-7.1 / AC-2.5: клієнт бачить «Скасована» і причину', async () => {
    const id = insertRequest({ phone: PHONE })
    await cancel(id, { reason: 'Дубль заявки № 3' })
    const status = await request(app).post('/api/requests/status').send({ number: id, phone: PHONE })
    expect(status.body.data).toMatchObject({ statusText: 'Скасована', cancelReason: 'Дубль заявки № 3' })
  })

  it('AC-7.1: «Призначену» заявку теж можна скасувати; огляд зникає в інспектора', async () => {
    const id = assigned()
    const res = await cancel(id, { reason: 'Клієнт подзвонив і відмовився' })

    expect(res.status).toBe(200)
    expect(row(id)).toMatchObject({ status: 'cancelled', inspector_id: null, inspection_date: null })
    const inspector = await loginAs(app, 'inspector1')
    expect((await inspector.get('/api/inspector/inspections?date=2026-12-03')).body.data).toEqual([])
  })

  it.each([
    ['без поля reason', {}],
    ['з порожньою причиною', { reason: '' }],
    ['з причиною лише з пробілів', { reason: '   ' }],
  ])('AC-7.2: скасування %s → 400 з полем reason, заявка не скасована', async (_name, body) => {
    const id = insertRequest({ phone: PHONE })
    const res = await cancel(id, body)

    expect(res.status).toBe(400)
    expect(res.body.error.details).toEqual([{ field: 'reason', message: expect.stringMatching(/причин/i) }])
    expect(row(id).status).toBe('new')
  })

  it('AC-7.2: задовга причина (понад 500 символів) → 400 з полем reason', async () => {
    const id = insertRequest()
    const res = await cancel(id, { reason: 'а'.repeat(501) })
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].field).toBe('reason')
  })

  it('AC-7.3: огляд уже проведено → 409 WRONG_STATUS, заявка не змінилась', async () => {
    const id = insertRequest({
      status: 'inspected',
      inspector_id: getUserIdByLogin('inspector1'),
      inspection_date: '2026-12-01',
      needs_repair: 1,
      result_comment: 'Потрібен ремонт',
      result_at: '2026-12-01T09:00:00.000Z',
    })
    const res = await cancel(id, { reason: 'Спроба' })

    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('WRONG_STATUS')
    expect(row(id)).toMatchObject({ status: 'inspected', cancel_reason: null })
  })

  it('AC-7.3: уже скасовану заявку повторно скасувати не можна → 409, перша причина лишається', async () => {
    const id = insertRequest({ status: 'cancelled', cancelled_by: 'client', cancelled_at: '2026-11-30T10:00:00.000Z' })
    const res = await cancel(id, { reason: 'Ще раз' })

    expect(res.status).toBe(409)
    expect(row(id)).toMatchObject({ cancelled_by: 'client', cancel_reason: null })
  })

  it.each(['999', 'abc'])('AC-7.1: заявки «%s» немає → 404', async (id) => {
    const res = await cancel(id, { reason: 'Дубль' })
    expect(res.status).toBe(404)
  })

  it('AC-12.4: інспектор не може скасувати заявку', async () => {
    const id = insertRequest()
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.post(`/api/dispatcher/requests/${id}/cancel`).send({ reason: 'Спроба' })
    expect(res.status).toBe(403)
    expect(row(id).status).toBe('new')
  })
})

describe('US-7: диспетчер ставить і знімає терміновість', () => {
  it('AC-7.4: звичайна заявка стає терміновою і переходить до термінових у списку', async () => {
    const urgentOld = insertRequest({ is_urgent: 1, created_at: '2026-11-28T09:00:00.000Z' })
    const regularOld = insertRequest({ created_at: '2026-11-29T09:00:00.000Z' })
    const regularNew = insertRequest({ created_at: '2026-11-30T09:00:00.000Z' })
    expect(await listIds()).toEqual([urgentOld, regularOld, regularNew])

    const res = await setUrgent(regularNew, true)

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ id: regularNew, isUrgent: true })
    expect(row(regularNew).is_urgent).toBe(1)
    // Серед термінових - від найстаріших: спершу та, що подана раніше
    expect(await listIds()).toEqual([urgentOld, regularNew, regularOld])
  })

  it('AC-7.5: термінова заявка стає звичайною і переходить до звичайних у списку', async () => {
    const urgent = insertRequest({ is_urgent: 1, created_at: '2026-11-30T09:00:00.000Z' })
    const regular = insertRequest({ created_at: '2026-11-29T09:00:00.000Z' })
    expect(await listIds()).toEqual([urgent, regular])

    const res = await setUrgent(urgent, false)

    expect(res.status).toBe(200)
    expect(res.body.data.isUrgent).toBe(false)
    expect(await listIds()).toEqual([regular, urgent])
  })

  it('AC-7.4: у списку інспектора на день терміновий огляд теж переходить першим', async () => {
    const inspectorId = getUserIdByLogin('inspector1')
    const first = insertRequest({ status: 'assigned', inspector_id: inspectorId, inspection_date: '2026-12-01', created_at: '2026-11-28T09:00:00.000Z' })
    const second = insertRequest({ status: 'assigned', inspector_id: inspectorId, inspection_date: '2026-12-01', created_at: '2026-11-29T09:00:00.000Z' })

    await setUrgent(second, true)

    const inspector = await loginAs(app, 'inspector1')
    const list = (await inspector.get('/api/inspector/inspections')).body.data as { id: number }[]
    expect(list.map((r) => r.id)).toEqual([second, first])
  })

  it.each([['yes'], [1], [null], [undefined]])('AC-7.4: urgent = %s → 400 з полем urgent', async (value) => {
    const id = insertRequest()
    const res = await setUrgent(id, value)
    expect(res.status).toBe(400)
    expect(res.body.error.details[0].field).toBe('urgent')
    expect(row(id).is_urgent).toBe(0)
  })

  it('AC-7.4: заявки немає → 404', async () => {
    expect((await setUrgent(999, true)).status).toBe(404)
  })

  it('AC-12.4: інспектор не може змінити терміновість', async () => {
    const id = insertRequest()
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.put(`/api/dispatcher/requests/${id}/urgent`).send({ urgent: true })
    expect(res.status).toBe(403)
    expect(row(id).is_urgent).toBe(0)
  })
})
