import { beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express
let dispatcher: Awaited<ReturnType<typeof loginAs>>
let ids: Record<string, number>

// Вівторок 01.12.2026; по дві заявки кожного статусу, призначені різним інспекторам
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
  dispatcher = await loginAs(app, 'dispatcher')

  const i1 = getUserIdByLogin('inspector1')
  const i2 = getUserIdByLogin('inspector2')
  ids = {
    newOld: insertRequest({ created_at: '2026-11-25T09:00:00.000Z' }),
    newUrgent: insertRequest({ is_urgent: 1, created_at: '2026-11-30T09:00:00.000Z' }),
    assignedI1: insertRequest({ status: 'assigned', inspector_id: i1, inspection_date: '2026-12-02', created_at: '2026-11-26T09:00:00.000Z' }),
    assignedI2: insertRequest({ status: 'assigned', inspector_id: i2, inspection_date: '2026-12-02', created_at: '2026-11-27T09:00:00.000Z' }),
    inspectedI1: insertRequest({
      status: 'inspected',
      inspector_id: i1,
      inspection_date: '2026-11-30',
      needs_repair: 0,
      result_at: '2026-11-30T12:00:00.000Z',
      created_at: '2026-11-24T09:00:00.000Z',
    }),
    cancelled: insertRequest({ status: 'cancelled', cancelled_by: 'client', cancelled_at: '2026-11-29T09:00:00.000Z', created_at: '2026-11-28T09:00:00.000Z' }),
  }
})

const list = (query = '') => dispatcher.get(`/api/dispatcher/requests${query}`)
const idsOf = (res: { body: { data: { id: number }[] } }) => res.body.data.map((r) => r.id)

describe('US-5: фільтри диспетчера', () => {
  it('AC-5.5: фільтр «Нова» → лише нові, термінові першими', async () => {
    const res = await list('?status=new')
    expect(res.status).toBe(200)
    expect(idsOf(res)).toEqual([ids.newUrgent, ids.newOld])
  })

  it.each([
    ['assigned', () => [ids.assignedI1, ids.assignedI2]],
    ['inspected', () => [ids.inspectedI1]],
    ['cancelled', () => [ids.cancelled]],
  ])('AC-5.5: фільтр за статусом %s → лише заявки з цим статусом', async (status, expected) => {
    const res = await list(`?status=${status}`)
    expect(idsOf(res)).toEqual(expected())
    expect(res.body.data.every((r: { status: string }) => r.status === status)).toBe(true)
  })

  it('AC-5.6: фільтр за інспектором → лише його заявки (призначені й проведені), від найстаріших', async () => {
    const res = await list(`?inspectorId=${getUserIdByLogin('inspector1')}`)
    expect(idsOf(res)).toEqual([ids.inspectedI1, ids.assignedI1])
  })

  it('AC-5.6: в інспектора без заявок → порожній список', async () => {
    const res = await list(`?inspectorId=${getUserIdByLogin('inspector3')}`)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([])
  })

  it('AC-5.5 / AC-5.6: обидва фільтри діють разом', async () => {
    const res = await list(`?status=assigned&inspectorId=${getUserIdByLogin('inspector2')}`)
    expect(idsOf(res)).toEqual([ids.assignedI2])
  })

  it('AC-5.1: без фільтрів і з порожніми фільтрами - усі заявки, як раніше', async () => {
    const all = idsOf(await list())
    expect(all).toHaveLength(6)
    expect(idsOf(await list('?status=&inspectorId='))).toEqual(all)
  })

  it.each(['done', 'NEW', '1'])('AC-5.5: невідомий статус «%s» → 400 з полем status', async (status) => {
    const res = await list(`?status=${status}`)
    expect(res.status).toBe(400)
    expect(res.body.error.details).toEqual([{ field: 'status', message: expect.any(String) }])
  })

  it('AC-5.6: id диспетчера чи неіснуючий id як інспектор → 400 з полем inspectorId', async () => {
    for (const value of [String(getUserIdByLogin('dispatcher')), '999', 'abc', '-1']) {
      const res = await list(`?inspectorId=${value}`)
      expect(res.status, value).toBe(400)
      expect(res.body.error.details[0].field).toBe('inspectorId')
    }
  })

  it('AC-12.4: інспектор не може дивитися список диспетчера навіть з фільтром', async () => {
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.get(`/api/dispatcher/requests?inspectorId=${getUserIdByLogin('inspector1')}`)
    expect(res.status).toBe(403)
  })

  it('AC-5.5 / AC-5.6: на сторінці диспетчера є обидва фільтри', async () => {
    const page = await dispatcher.get('/staff/dispatcher.html')
    expect(page.text).toMatch(/<select[^>]*id="filter-status"/)
    expect(page.text).toMatch(/<select[^>]*id="filter-inspector"/)
    for (const status of ['new', 'assigned', 'inspected', 'cancelled']) {
      expect(page.text).toContain(`<option value="${status}">`)
    }
  })
})
