import { beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

beforeEach(async () => {
  app = await createTestApp()
  // 1 грудня 2026 — вівторок
  setNow('2026-12-01T10:00:00+02:00')
})

describe('US-6: призначення і перепризначення огляду', () => {
  it('AC-6.1: GET /api/dispatcher/inspectors повертає трьох інспекторів, а призначення переводить нову заявку у «Призначена»', async () => {
    const dispatcher = await loginAs(app, 'dispatcher')

    const inspectorsRes = await dispatcher.get('/api/dispatcher/inspectors')
    expect(inspectorsRes.status).toBe(200)
    expect(inspectorsRes.body.data).toHaveLength(3)
    expect(inspectorsRes.body.data.map((i: { name: string }) => i.name)).toEqual([
      'Інспектор 1',
      'Інспектор 2',
      'Інспектор 3',
    ])

    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({ status: 'new' })

    const assignRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-03' })

    expect(assignRes.status).toBe(200)
    expect(assignRes.body.data).toMatchObject({
      id,
      status: 'assigned',
      inspectorId: inspector1Id,
      inspectorName: 'Інспектор 1',
      inspectionDate: '2026-12-03',
    })
  })

  it('AC-6.2: перепризначення змінює інспектора та дату', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-02',
    })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector2Id, date: '2026-12-04' })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'assigned',
      inspectorId: inspector2Id,
      inspectorName: 'Інспектор 2',
      inspectionDate: '2026-12-04',
    })
  })

  it('AC-6.3: ліміт 4 огляди на день — пʼятий на ту саму дату повертає 409 INSPECTOR_DAY_FULL', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'inspected', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })

    const fifthId = insertRequest({ status: 'new' })
    const dispatcher = await loginAs(app, 'dispatcher')

    const res = await dispatcher
      .put(`/api/dispatcher/requests/${fifthId}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-02' })

    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('INSPECTOR_DAY_FULL')
  })

  it('AC-6.3: скасовані заявки не входять у ліміт 4 огляди, а перепризначення самої заявки не рахує її вдруге', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')

    const ownId = insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'assigned', inspector_id: inspector1Id, inspection_date: '2026-12-02' })
    insertRequest({ status: 'cancelled', inspector_id: inspector1Id, inspection_date: '2026-12-02' })

    const dispatcher = await loginAs(app, 'dispatcher')

    // Перепризначення тієї ж заявки тому ж інспектору на ту саму дату не перевищує ліміт
    const reassignSame = await dispatcher
      .put(`/api/dispatcher/requests/${ownId}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-02' })
    expect(reassignSame.status).toBe(200)

    // Після перенесення ownId на інспектор2, в інспектор1 зʼявляється 1 вільне місце (скасована не рахується)
    const moveOwn = await dispatcher
      .put(`/api/dispatcher/requests/${ownId}/assignment`)
      .send({ inspectorId: inspector2Id, date: '2026-12-02' })
    expect(moveOwn.status).toBe(200)

    const anotherNew = insertRequest({ status: 'new' })
    const assignFourth = await dispatcher
      .put(`/api/dispatcher/requests/${anotherNew}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-02' })
    expect(assignFourth.status).toBe(200)
  })

  it('AC-6.4: заявку в статусі «Огляд проведено» або «Скасована» не можна призначити → 409 WRONG_STATUS, неіснуючу → 404', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspectedId = insertRequest({ status: 'inspected', inspector_id: inspector1Id, inspection_date: '2026-12-01' })
    const cancelledId = insertRequest({ status: 'cancelled', cancelled_by: 'client' })

    const dispatcher = await loginAs(app, 'dispatcher')

    const resInspected = await dispatcher
      .put(`/api/dispatcher/requests/${inspectedId}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-03' })
    expect(resInspected.status).toBe(409)
    expect(resInspected.body.error.code).toBe('WRONG_STATUS')

    const resCancelled = await dispatcher
      .put(`/api/dispatcher/requests/${cancelledId}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-03' })
    expect(resCancelled.status).toBe(409)
    expect(resCancelled.body.error.code).toBe('WRONG_STATUS')

    const resMissing = await dispatcher
      .put('/api/dispatcher/requests/99999/assignment')
      .send({ inspectorId: inspector1Id, date: '2026-12-03' })
    expect(resMissing.status).toBe(404)
  })

  it('AC-6.5: призначення на іншу дату, ніж бажана дата клієнта, зберігається одразу без підтвердження', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({ desired_date: '2026-12-10', status: 'new' })

    const dispatcher = await loginAs(app, 'dispatcher')
    const res = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-02' })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'assigned',
      desiredDate: '2026-12-10',
      inspectionDate: '2026-12-02',
    })
  })

  it('AC-6.6: дата в минулому, субота або неділя → 400 VALIDATION з полем date; сьогодні (робочий день) і дата далі ніж за 30 днів дозволені', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({ status: 'new' })
    const dispatcher = await loginAs(app, 'dispatcher')

    // 2026-11-30 — вчора, 2026-12-05 — субота, 2026-12-06 — неділя
    for (const badDate of ['2026-11-30', '2026-12-05', '2026-12-06']) {
      const res = await dispatcher
        .put(`/api/dispatcher/requests/${id}/assignment`)
        .send({ inspectorId: inspector1Id, date: badDate })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('VALIDATION')
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('date')
    }

    // Сьогоднішня робоча дата (вівторок 2026-12-01) дозволена
    const todayRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2026-12-01' })
    expect(todayRes.status).toBe(200)

    // Дата далі ніж за 30 днів (2027-01-15 — пʼятниця) теж дозволена
    const farRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: inspector1Id, date: '2027-01-15' })
    expect(farRes.status).toBe(200)
  })

  it('AC-6.7: без інспектора або без дати → 400 VALIDATION з обома полями; неіснуючий або не-інспектор (диспетчер) → 400 з полем inspectorId', async () => {
    const dispatcherId = getUserIdByLogin('dispatcher')
    const id = insertRequest({ status: 'new' })
    const dispatcher = await loginAs(app, 'dispatcher')

    const emptyRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: null, date: '' })
    expect(emptyRes.status).toBe(400)
    expect(emptyRes.body.error.code).toBe('VALIDATION')
    expect(emptyRes.body.error.details.map((d: { field: string }) => d.field)).toEqual(['inspectorId', 'date'])

    const missingInspRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: 99999, date: '2026-12-02' })
    expect(missingInspRes.status).toBe(400)
    expect(missingInspRes.body.error.details.map((d: { field: string }) => d.field)).toContain('inspectorId')

    const nonInspRes = await dispatcher
      .put(`/api/dispatcher/requests/${id}/assignment`)
      .send({ inspectorId: dispatcherId, date: '2026-12-02' })
    expect(nonInspRes.status).toBe(400)
    expect(nonInspRes.body.error.details.map((d: { field: string }) => d.field)).toContain('inspectorId')
  })

  it('AC-12.4: інспектор не має доступу до списку інспекторів диспетчера → 403', async () => {
    const inspector = await loginAs(app, 'inspector1')
    const res = await inspector.get('/api/dispatcher/inspectors')
    expect(res.status).toBe(403)
  })
})
