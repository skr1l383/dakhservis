import { beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { getUserIdByLogin, insertPhoto, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T10:00:00+02:00')
})

describe('US-8: сторінка інспектора', () => {
  it('AC-8.1: інспектор бачить свої огляди на сьогодні з даними клієнта, описом і фото із заявки; огляди на інші дні та скасовані не потрапляють', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')

    const todayId = insertRequest({
      client_name: 'Сергій Ткаченко',
      phone: '+380671234567',
      address: 'Київ, вул. Хрещатик, 10',
      roof_type: 'metal_tile',
      description: 'Підтікає біля мансардного вікна',
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      is_urgent: 1,
    })
    const photoId = insertPhoto(todayId, { kind: 'request', mime: 'image/jpeg' })

    // Інший день, скасована та нова — не мають потрапити
    insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-02',
    })
    insertRequest({
      status: 'cancelled',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      cancelled_by: 'dispatcher',
      cancel_reason: 'Дубль',
    })
    insertRequest({ status: 'new' })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1.get('/api/inspector/inspections')

    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0]).toMatchObject({
      id: todayId,
      clientName: 'Сергій Ткаченко',
      phone: '+380671234567',
      address: 'Київ, вул. Хрещатик, 10',
      roofType: 'metal_tile',
      description: 'Підтікає біля мансардного вікна',
      isUrgent: true,
      status: 'assigned',
      inspectionDate: '2026-12-01',
    })
    expect(res.body.data[0].requestPhotos).toHaveLength(1)
    expect(res.body.data[0].requestPhotos[0].url).toBe(`/api/photos/${photoId}`)
  })

  it('AC-8.2: термінові огляди йдуть першими, всередині групи від найстаріших до найновіших', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')

    const normalNewer = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      is_urgent: 0,
      created_at: '2026-12-01T09:00:00.000Z',
    })
    const urgentNewer = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      is_urgent: 1,
      created_at: '2026-12-01T08:00:00.000Z',
    })
    const normalOlder = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      is_urgent: 0,
      created_at: '2026-12-01T06:00:00.000Z',
    })
    const urgentOlder = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      is_urgent: 1,
      created_at: '2026-12-01T07:00:00.000Z',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1.get('/api/inspector/inspections')

    expect(res.status).toBe(200)
    expect(res.body.data.map((item: { id: number }) => item.id)).toEqual([
      urgentOlder,
      urgentNewer,
      normalOlder,
      normalNewer,
    ])
  })

  it('AC-8.3: огляди іншого інспектора не видно в списку, а відкриття чужого огляду дає 404', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')

    const ownId = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })
    const otherId = insertRequest({
      status: 'assigned',
      inspector_id: inspector2Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const listRes = await inspector1.get('/api/inspector/inspections')
    expect(listRes.status).toBe(200)
    expect(listRes.body.data.map((i: { id: number }) => i.id)).toEqual([ownId])

    const otherRes = await inspector1.get(`/api/inspector/inspections/${otherId}`)
    expect(otherRes.status).toBe(404)
  })

  it('AC-8.1 / AC-11.1: відкриття свого огляду повертає деталі, фото й результат після огляду без resultCorrectedAt; неіснуючий або нечисловий → 404', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')

    const inspectedId = insertRequest({
      status: 'inspected',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      needs_repair: 1,
      result_comment: 'Потрібна герметизація стиків',
      result_at: '2026-12-01T14:00:00.000Z',
      result_corrected_at: '2026-12-01T16:00:00.000Z',
    })
    const reqPhoto = insertPhoto(inspectedId, { kind: 'request', mime: 'image/jpeg' })
    const resPhoto = insertPhoto(inspectedId, { kind: 'result', mime: 'image/png' })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1.get(`/api/inspector/inspections/${inspectedId}`)

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id: inspectedId,
      status: 'inspected',
      needsRepair: true,
      resultComment: 'Потрібна герметизація стиків',
      resultAt: '2026-12-01T14:00:00.000Z',
    })
    expect(res.body.data).not.toHaveProperty('resultCorrectedAt')
    expect(res.body.data.requestPhotos.map((p: { id: string }) => p.id)).toEqual([reqPhoto])
    expect(res.body.data.resultPhotos.map((p: { id: string }) => p.id)).toEqual([resPhoto])

    expect((await inspector1.get('/api/inspector/inspections/99999')).status).toBe(404)
    expect((await inspector1.get('/api/inspector/inspections/abc')).status).toBe(404)
  })

  it('AC-12.5: диспетчер не має доступу до маршрутів інспектора → 403', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')
    expect((await dispatcher.get('/api/inspector/inspections')).status).toBe(403)
    expect((await dispatcher.get('/api/inspector/inspections/1')).status).toBe(403)
  })

  it('AC-8.4: інспектор обирає іншу дату через ?date= і бачить свої огляди на цю дату', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })
    const otherDayId = insertRequest({
      client_name: 'Ольга Савченко',
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-03',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1.get('/api/inspector/inspections?date=2026-12-03')

    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0]).toMatchObject({
      id: otherDayId,
      clientName: 'Ольга Савченко',
      inspectionDate: '2026-12-03',
    })
  })

  it('AC-8.4: некоректний формат ?date= → 400 VALIDATION з полем date', async () => {
    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1.get('/api/inspector/inspections?date=2026-02-30')

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('date')
  })
})
