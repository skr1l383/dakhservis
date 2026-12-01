import { beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T14:00:00+02:00')
})

describe('US-10: огляд не відбувся', () => {
  it('AC-10.1: позначка «огляд не відбувся» з коментарем повертає заявку в «Нова» з коментарем і прибирає її зі списку інспектора', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/missed`)
      .send({ comment: 'Клієнт не відчинив двері' })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'new',
      missedComment: 'Клієнт не відчинив двері',
    })
    expect(res.body.data.missedAt).toBeTruthy()

    // Зникає зі списку і картки інспектора
    const listRes = await inspector1.get('/api/inspector/inspections')
    expect(listRes.status).toBe(200)
    expect(listRes.body.data).toHaveLength(0)
    expect((await inspector1.get(`/api/inspector/inspections/${id}`)).status).toBe(404)

    // Диспетчер бачить позначку й коментар у списку
    const dispatcher = await loginAs(app, 'dispatcher')
    const dispList = await dispatcher.get('/api/dispatcher/requests')
    expect(dispList.status).toBe(200)
    expect(dispList.body.data[0]).toMatchObject({
      id,
      status: 'new',
      inspectorId: null,
      inspectionDate: null,
      missedComment: 'Клієнт не відчинив двері',
    })
    expect(dispList.body.data[0].missedAt).toBeTruthy()
  })

  it('AC-10.2: позначка «огляд не відбувся» без коментаря → 400 VALIDATION з полем comment, статус не змінюється', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/missed`)
      .send({ comment: '   ' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('comment')

    const check = await inspector1.get(`/api/inspector/inspections/${id}`)
    expect(check.status).toBe(200)
    expect(check.body.data.status).toBe('assigned')
  })

  it('AC-10.3: після «огляд не відбувся» диспетчер може призначити заявку знову за правилами US-6, а старий слот інспектора звільняється', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')

    const missedId = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-02',
    })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })

    const inspector1 = await loginAs(app, 'inspector1')
    expect(
      (await inspector1.post(`/api/inspector/inspections/${missedId}/missed`).send({ comment: 'Перенесено клієнтом' }))
        .status,
    ).toBe(200)

    // Уже проведений або чужий огляд не можна позначити як «не відбувся»
    const inspectedId = insertRequest({
      status: 'inspected',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })
    const otherId = insertRequest({
      status: 'assigned',
      inspector_id: inspector2Id,
      inspection_date: '2026-12-01',
    })
    expect(
      (await inspector1.post(`/api/inspector/inspections/${inspectedId}/missed`).send({ comment: 'Пізно' })).status,
    ).toBe(409)
    expect(
      (await inspector1.post(`/api/inspector/inspections/${otherId}/missed`).send({ comment: 'Чужий' })).status,
    ).toBe(404)

    const dispatcher = await loginAs(app, 'dispatcher')
    // Слот інспектора 1 на 2026-12-02 звільнився, а missedId можна призначити заново (позначка знімається)
    const reassignRes = await dispatcher
      .put(`/api/dispatcher/requests/${missedId}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-02' })
    expect(reassignRes.status).toBe(200)
    expect(reassignRes.body.data).toMatchObject({
      id: missedId,
      status: 'assigned',
      inspectorId: inspector1Id,
      inspectionDate: '2026-12-02',
      missedComment: null,
      missedAt: null,
    })
  })

  it('AC-10.4: після «огляд не відбувся» заявка повертається в «Нова» (для клієнта «Прийнята»), а після повторного призначення має нову дату', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const missedRes = await inspector1
      .post(`/api/inspector/inspections/${id}/missed`)
      .send({ comment: 'Недоступний вхід на дах' })
    expect(missedRes.status).toBe(200)
    expect(missedRes.body.data.status).toBe('new')

    const dispatcher = await loginAs(app, 'dispatcher')
    const beforeReassign = await dispatcher.get(`/api/dispatcher/requests/${id}`)
    expect(beforeReassign.body.data.status).toBe('new')
    expect(beforeReassign.body.data.inspectionDate).toBeNull()

    const reassigned = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-04' })
    expect(reassigned.status).toBe(200)
    expect(reassigned.body.data).toMatchObject({
      id,
      status: 'assigned',
      inspectionDate: '2026-12-04',
    })
  })
})
