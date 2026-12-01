import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import {
  MINIMAL_JPEG,
  MINIMAL_PNG,
  getUserIdByLogin,
  insertPhoto,
  insertRequest,
} from './fixtures.ts'
import { createTestApp, loginAs } from './helpers.ts'

let app: Express
beforeEach(async () => {
  app = await createTestApp()
})

describe('US-5: список заявок у диспетчера', () => {
  it('AC-5.1: диспетчер бачить заявки в усіх статусах з потрібними полями', async () => {
    const inspectorId = getUserIdByLogin('inspector1')

    const idNew = insertRequest({
      client_name: 'Олена Коваль',
      phone: '+380671112233',
      address: 'Київ, вул. Польова, 5',
      roof_type: 'other',
      roof_type_other: 'Фальцева мідь',
      created_at: '2026-12-01T08:00:00.000Z',
      status: 'new',
    })
    const idAssigned = insertRequest({
      client_name: 'Тарас Бондар',
      created_at: '2026-12-01T09:00:00.000Z',
      status: 'assigned',
      inspector_id: inspectorId,
      inspection_date: '2026-12-02',
      is_urgent: 1,
    })
    const idInspected = insertRequest({
      client_name: 'Марія Сидоренко',
      created_at: '2026-12-01T10:00:00.000Z',
      status: 'inspected',
      inspector_id: inspectorId,
      inspection_date: '2026-12-01',
      needs_repair: 1,
      result_comment: 'Потрібна заміна листа',
      result_at: '2026-12-01T15:00:00.000Z',
    })
    const idCancelled = insertRequest({
      client_name: 'Петро Іваненко',
      created_at: '2026-12-01T11:00:00.000Z',
      status: 'cancelled',
      cancelled_by: 'client',
      cancelled_at: '2026-12-01T12:00:00.000Z',
    })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get('/api/dispatcher/requests')

    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(4)

    const byId = new Map<number, Record<string, unknown>>(
      res.body.data.map((item: Record<string, unknown>) => [item.id as number, item]),
    )

    expect(byId.get(idNew)).toMatchObject({
      id: idNew,
      createdAt: '2026-12-01T08:00:00.000Z',
      clientName: 'Олена Коваль',
      phone: '+380671112233',
      address: 'Київ, вул. Польова, 5',
      roofType: 'other',
      roofTypeOther: 'Фальцева мідь',
      isUrgent: false,
      status: 'new',
      inspectorId: null,
      inspectorName: null,
      inspectionDate: null,
      cancelledBy: null,
    })
    expect(byId.get(idAssigned)).toMatchObject({
      id: idAssigned,
      isUrgent: true,
      status: 'assigned',
      inspectorId,
      inspectorName: 'Інспектор 1',
      inspectionDate: '2026-12-02',
    })
    expect(byId.get(idInspected)).toMatchObject({
      id: idInspected,
      status: 'inspected',
      inspectorId,
      inspectorName: 'Інспектор 1',
      inspectionDate: '2026-12-01',
    })
    expect(byId.get(idCancelled)).toMatchObject({
      id: idCancelled,
      status: 'cancelled',
      cancelledBy: 'client',
    })
  })

  it('AC-5.2: термінові першими, всередині групи від найстаріших до найновіших', async () => {
    const normalNewer = insertRequest({ is_urgent: 0, created_at: '2026-12-01T12:00:00.000Z' })
    const urgentNewer = insertRequest({ is_urgent: 1, created_at: '2026-12-01T11:00:00.000Z' })
    const normalOlder = insertRequest({ is_urgent: 0, created_at: '2026-12-01T08:00:00.000Z' })
    const urgentOlder = insertRequest({ is_urgent: 1, created_at: '2026-12-01T09:00:00.000Z' })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get('/api/dispatcher/requests')

    expect(res.status).toBe(200)
    expect(res.body.data.map((r: { id: number }) => r.id)).toEqual([
      urgentOlder,
      urgentNewer,
      normalOlder,
      normalNewer,
    ])
  })

  it('AC-5.3: заявка після «огляд не відбувся» містить позначку та коментар інспектора у списку', async () => {
    const id = insertRequest({
      status: 'new',
      missed_comment: 'Клієнта не було вдома',
      missed_at: '2026-12-01T14:20:00.000Z',
    })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get('/api/dispatcher/requests')

    expect(res.status).toBe(200)
    expect(res.body.data[0]).toMatchObject({
      id,
      status: 'new',
      missedComment: 'Клієнта не було вдома',
      missedAt: '2026-12-01T14:20:00.000Z',
    })
  })

  it('AC-5.4: картка заявки містить усі поля, фото клієнта та результат з фото інспектора', async () => {
    const inspectorId = getUserIdByLogin('inspector2')
    const id = insertRequest({
      client_name: 'Ганна Мельник',
      phone: '+380501112233',
      address: 'Бровари, вул. Лісова, 10',
      roof_type: 'metal_tile',
      description: 'Відійшов коник біля димаря',
      desired_date: '2026-12-04',
      is_urgent: 1,
      status: 'inspected',
      inspector_id: inspectorId,
      inspection_date: '2026-12-02',
      needs_repair: 1,
      result_comment: 'Потрібне кріплення коника',
      result_at: '2026-12-02T13:00:00.000Z',
      result_corrected_at: '2026-12-02T16:30:00.000Z',
    })
    const clientPhotoId = insertPhoto(id, { kind: 'request', mime: 'image/jpeg' })
    const inspectorPhotoId = insertPhoto(id, { kind: 'result', mime: 'image/png' })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher.get(`/api/dispatcher/requests/${id}`)

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      clientName: 'Ганна Мельник',
      phone: '+380501112233',
      address: 'Бровари, вул. Лісова, 10',
      roofType: 'metal_tile',
      description: 'Відійшов коник біля димаря',
      desiredDate: '2026-12-04',
      isUrgent: true,
      consent: true,
      status: 'inspected',
      inspectorId,
      inspectorName: 'Інспектор 2',
      inspectionDate: '2026-12-02',
      needsRepair: true,
      resultComment: 'Потрібне кріплення коника',
      resultAt: '2026-12-02T13:00:00.000Z',
      resultCorrectedAt: '2026-12-02T16:30:00.000Z',
    })
    expect(res.body.data.requestPhotos).toEqual([
      {
        id: clientPhotoId,
        kind: 'request',
        mime: 'image/jpeg',
        size: MINIMAL_JPEG.length,
        url: `/api/photos/${clientPhotoId}`,
      },
    ])
    expect(res.body.data.resultPhotos).toEqual([
      {
        id: inspectorPhotoId,
        kind: 'result',
        mime: 'image/png',
        size: MINIMAL_PNG.length,
        url: `/api/photos/${inspectorPhotoId}`,
      },
    ])
  })

  it('AC-5.4: неіснуюча або нечислова заявка → 404', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    expect((await dispatcher.get('/api/dispatcher/requests/99999')).status).toBe(404)
    expect((await dispatcher.get('/api/dispatcher/requests/abc')).status).toBe(404)
  })
})

describe('Доступ до фото і розмежування ролей', () => {
  it('AC-5.4: диспетчер відкриває будь-яке фото (клієнта і результату) з правильним Content-Type', async () => {
    const inspectorId = getUserIdByLogin('inspector1')
    const id = insertRequest({ status: 'inspected', inspector_id: inspectorId, inspection_date: '2026-12-02' })
    const reqPhoto = insertPhoto(id, { kind: 'request', mime: 'image/jpeg' })
    const resPhoto = insertPhoto(id, { kind: 'result', mime: 'image/png' })

    const dispatcher = await loginAs(app, 'dispatcher')

    const r1 = await dispatcher.get(`/api/photos/${reqPhoto}`)
    expect(r1.status).toBe(200)
    expect(r1.headers['content-type']).toMatch(/^image\/jpeg/)
    expect(Buffer.from(r1.body)).toEqual(MINIMAL_JPEG)

    const r2 = await dispatcher.get(`/api/photos/${resPhoto}`)
    expect(r2.status).toBe(200)
    expect(r2.headers['content-type']).toMatch(/^image\/png/)
    expect(Buffer.from(r2.body)).toEqual(MINIMAL_PNG)
  })

  it('AC-2.4 / AC-12.3: неавторизований запит на фото → 401', async () => {
    const id = insertRequest()
    const photoId = insertPhoto(id)

    const res = await request(app).get(`/api/photos/${photoId}`)
    expect(res.status).toBe(401)
  })

  it('AC-8.1 / AC-8.3: інспектор відкриває фото свого огляду (200), чуже чи непризначене → 404', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')

    const ownReq = insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    const otherReq = insertRequest({ status: 'assigned', inspector_id: inspector2Id, inspection_date: '2026-12-02' })
    const unassignedReq = insertRequest({ status: 'new' })

    const ownPhoto = insertPhoto(ownReq)
    const otherPhoto = insertPhoto(otherReq)
    const unassignedPhoto = insertPhoto(unassignedReq)

    const inspector1 = await loginAs(app, 'inspector1')
    expect((await inspector1.get(`/api/photos/${ownPhoto}`)).status).toBe(200)
    expect((await inspector1.get(`/api/photos/${otherPhoto}`)).status).toBe(404)
    expect((await inspector1.get(`/api/photos/${unassignedPhoto}`)).status).toBe(404)
    expect((await inspector1.get('/api/photos/nonexistent-photo')).status).toBe(404)
  })

  it('AC-12.4: інспектор не має доступу до картки заявки диспетчера → 403', async () => {
    const id = insertRequest()
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.get(`/api/dispatcher/requests/${id}`)
    expect(res.status).toBe(403)
  })
})
