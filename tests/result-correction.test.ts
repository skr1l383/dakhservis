import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { getDb } from '../src/db/connect.ts'
import { getUserIdByLogin, insertPhoto, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
let dispatcher: Awaited<ReturnType<typeof loginAs>>

// Вівторок 01.12.2026, 15:00 за Києвом: огляд проведено о 12:00
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T15:00:00+02:00')
  dispatcher = await loginAs(app, 'dispatcher')
})

const PHONE = '+380671234567'
const RESULT_AT = '2026-12-01T10:00:00.000Z'

const inspected = (overrides: Record<string, unknown> = {}) =>
  insertRequest({
    phone: PHONE,
    status: 'inspected',
    inspector_id: getUserIdByLogin('inspector1'),
    inspection_date: '2026-12-01',
    needs_repair: 0,
    result_comment: 'Все гаразд',
    result_at: RESULT_AT,
    ...overrides,
  })

const correct = (id: number | string, body: Record<string, unknown>) =>
  dispatcher.put(`/api/dispatcher/requests/${id}/result`).send(body)
const row = (id: number) => getDb().prepare('SELECT * FROM requests WHERE id = ?').get(id) as Record<string, unknown>
const fieldsOf = (res: request.Response) => res.body.error.details.map((d: { field: string }) => d.field)

describe('US-11: диспетчер виправляє результат огляду', () => {
  it('AC-11.2: диспетчер змінює висновок і коментар → зберігається новий результат', async () => {
    const id = inspected()
    const res = await correct(id, { needsRepair: true, comment: '  Інспектор пропустив тріщину біля труби  ' })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'inspected',
      needsRepair: true,
      resultComment: 'Інспектор пропустив тріщину біля труби',
      resultAt: RESULT_AT,
      resultCorrectedAt: '2026-12-01T13:00:00.000Z',
    })
    expect(row(id)).toMatchObject({
      status: 'inspected',
      needs_repair: 1,
      result_comment: 'Інспектор пропустив тріщину біля труби',
      result_at: RESULT_AT,
      result_corrected_at: '2026-12-01T13:00:00.000Z',
    })
  })

  it('AC-11.2: клієнт бачить виправлений висновок і коментар без позначки про виправлення', async () => {
    const id = inspected()
    await correct(id, { needsRepair: true, comment: 'Потрібна заміна 3 листів' })

    const status = await request(app).post('/api/requests/status').send({ number: id, phone: PHONE })
    expect(status.body.data.result).toEqual({ needsRepair: true, comment: 'Потрібна заміна 3 листів' })
    expect(JSON.stringify(status.body)).not.toMatch(/corrected/i)
  })

  it('AC-11.2: висновок «ремонт не потрібен» можна зберегти без коментаря', async () => {
    const id = inspected({ needs_repair: 1, result_comment: 'Потрібен ремонт' })
    const res = await correct(id, { needsRepair: false, comment: '' })
    expect(res.status).toBe(200)
    expect(row(id)).toMatchObject({ needs_repair: 0, result_comment: null })
  })

  it('AC-11.2: фото інспектора під час виправлення не змінюються (Р-9)', async () => {
    const id = inspected()
    const photo = insertPhoto(id, { kind: 'result' })
    const res = await correct(id, { needsRepair: true, comment: 'Потрібен ремонт' })

    expect(res.body.data.resultPhotos).toEqual([expect.objectContaining({ id: photo })])
    expect(getDb().prepare('SELECT id FROM photos').all()).toEqual([{ id: photo }])
  })

  it('AC-11.2: виправлення можна зробити повторно; час виправлення оновлюється', async () => {
    const id = inspected()
    await correct(id, { needsRepair: true, comment: 'Перша правка' })
    setNow('2026-12-01T16:30:00+02:00')
    await correct(id, { needsRepair: true, comment: 'Друга правка' })
    expect(row(id)).toMatchObject({ result_comment: 'Друга правка', result_corrected_at: '2026-12-01T14:30:00.000Z' })
  })

  it('AC-11.3: «потрібен ремонт» без коментаря → 400 з полем comment, результат не змінився', async () => {
    const id = inspected()
    const res = await correct(id, { needsRepair: true, comment: '   ' })

    expect(res.status).toBe(400)
    expect(fieldsOf(res)).toEqual(['comment'])
    expect(row(id)).toMatchObject({ needs_repair: 0, result_comment: 'Все гаразд', result_corrected_at: null })
  })

  it.each([[{}], [{ needsRepair: 'maybe' }], [{ needsRepair: null, comment: 'x' }]])(
    'AC-11.3: без висновку (%j) → 400 з полем needsRepair',
    async (body) => {
      const id = inspected()
      const res = await correct(id, body)
      expect(res.status).toBe(400)
      expect(fieldsOf(res)).toContain('needsRepair')
      expect(row(id).result_corrected_at).toBeNull()
    },
  )

  it('AC-11.3: коментар понад 2000 символів → 400 з полем comment', async () => {
    const id = inspected()
    const res = await correct(id, { needsRepair: true, comment: 'а'.repeat(2001) })
    expect(fieldsOf(res)).toEqual(['comment'])
  })

  it.each(['new', 'assigned', 'cancelled'])(
    'AC-11.2: заявку в статусі %s виправляти нічого - результату ще немає → 409 WRONG_STATUS',
    async (status) => {
      const id = insertRequest({
        status,
        ...(status === 'assigned' ? { inspector_id: getUserIdByLogin('inspector1'), inspection_date: '2026-12-02' } : {}),
        ...(status === 'cancelled' ? { cancelled_by: 'client', cancelled_at: '2026-12-01T09:00:00.000Z' } : {}),
      })
      const res = await correct(id, { needsRepair: true, comment: 'Спроба' })
      expect(res.status).toBe(409)
      expect(res.body.error.code).toBe('WRONG_STATUS')
      expect(row(id)).toMatchObject({ status, needs_repair: null, result_corrected_at: null })
    },
  )

  it.each(['999', 'abc'])('AC-11.2: заявки «%s» немає → 404', async (id) => {
    expect((await correct(id, { needsRepair: false })).status).toBe(404)
  })

  it('AC-11.1 / AC-12.5: інспектор не може скористатися виправленням диспетчера', async () => {
    const id = inspected()
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.put(`/api/dispatcher/requests/${id}/result`).send({ needsRepair: true, comment: 'Моя правка' })
    expect(res.status).toBe(403)
    expect(row(id)).toMatchObject({ needs_repair: 0, result_comment: 'Все гаразд' })
  })

  it('AC-11.1: після виправлення інспектор бачить новий результат, але змінити його не може', async () => {
    const id = inspected()
    await correct(id, { needsRepair: true, comment: 'Виправлено диспетчером' })
    const inspector = await loginAs(app, 'inspector1')

    const view = await inspector.get(`/api/inspector/inspections/${id}`)
    expect(view.body.data).toMatchObject({ needsRepair: true, resultComment: 'Виправлено диспетчером' })

    const attempt = await inspector.post(`/api/inspector/inspections/${id}/result`).field('needsRepair', 'false')
    expect(attempt.status).toBe(409)
  })
})
