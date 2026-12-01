import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { getDb } from '../src/db/connect.ts'
import { MINIMAL_JPEG, MINIMAL_PNG, getUserIdByLogin, insertRequest } from './fixtures.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-01T14:00:00+02:00')
})

afterEach(() => {
  try {
    const rows = getDb().prepare('SELECT id FROM photos').all() as { id: string }[]
    for (const row of rows) {
      fs.rmSync(path.join(config.uploadsDir, row.id), { force: true })
    }
  } catch {
    // База могла бути не відкрита, якщо тест упав до createTestApp
  }
})

describe('US-9 & US-11: внесення результату огляду', () => {
  it('AC-9.1: висновок «ремонт не потрібен» без коментаря переводить огляд у «Огляд проведено»', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'false')

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      id,
      status: 'inspected',
      needsRepair: false,
      resultComment: null,
    })
    expect(res.body.data.resultAt).toBeTruthy()
  })

  it('AC-9.2: висновок «потрібен ремонт» без коментаря → 400 VALIDATION з полем comment; з коментарем → 200', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const failRes = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'true')
      .field('comment', '   ')

    expect(failRes.status).toBe(400)
    expect(failRes.body.error.code).toBe('VALIDATION')
    expect(failRes.body.error.details.map((d: { field: string }) => d.field)).toContain('comment')

    const okRes = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'true')
      .field('comment', 'Потрібно замінити коник і два листи')

    expect(okRes.status).toBe(200)
    expect(okRes.body.data).toMatchObject({
      id,
      status: 'inspected',
      needsRepair: true,
      resultComment: 'Потрібно замінити коник і два листи',
    })
  })

  it('AC-9.3: без висновку → 400 VALIDATION з полем needsRepair', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('comment', 'Якийсь коментар')

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('needsRepair')
  })

  it('AC-9.4: збереження результату з фото JPEG і PNG (до 10 штук, до 10 МБ) зберігає фото і робить їх доступними диспетчеру', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const req = inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'true')
      .field('comment', 'Тріщини на шифері')

    for (let i = 0; i < 5; i += 1) {
      req.attach('photos', MINIMAL_JPEG, { filename: `roof-${i}.jpg`, contentType: 'image/jpeg' })
      req.attach('photos', MINIMAL_PNG, { filename: `roof-${i}.png`, contentType: 'image/png' })
    }

    const res = await req
    expect(res.status).toBe(200)
    const resultPhotos = res.body.data.resultPhotos as { url: string; mime: string }[]
    expect(resultPhotos).toHaveLength(10)

    const jpegPhoto = resultPhotos.find((p) => p.mime === 'image/jpeg')!
    const pngPhoto = resultPhotos.find((p) => p.mime === 'image/png')!
    expect(jpegPhoto).toBeDefined()
    expect(pngPhoto).toBeDefined()

    const dispatcher = await loginAs(app, 'dispatcher')

    const p1 = await dispatcher.get(jpegPhoto.url)
    expect(p1.status).toBe(200)
    expect(Buffer.from(p1.body)).toEqual(MINIMAL_JPEG)

    const p2 = await dispatcher.get(pngPhoto.url)
    expect(p2.status).toBe(200)
    expect(Buffer.from(p2.body)).toEqual(MINIMAL_PNG)
  })

  it('AC-9.5: 11 фото → 400 VALIDATION з полем photos, результат не зберігається', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')
    const req = inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'false')

    for (let i = 0; i < 11; i += 1) {
      req.attach('photos', MINIMAL_JPEG, { filename: `photo-${i}.jpg`, contentType: 'image/jpeg' })
    }

    const res = await req
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('photos')

    const check = await inspector1.get(`/api/inspector/inspections/${id}`)
    expect(check.body.data.status).toBe('assigned')
  })

  it('AC-9.5: фото більше 10 МБ → 400 VALIDATION з полем photos, результат не зберігається', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1)
    MINIMAL_JPEG.copy(oversized, 0)

    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'false')
      .attach('photos', oversized, { filename: 'huge.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('photos')

    const check = await inspector1.get(`/api/inspector/inspections/${id}`)
    expect(check.body.data.status).toBe('assigned')
  })

  it('AC-9.5: файл не JPEG і не PNG (навіть з розширенням .jpg) → 400 VALIDATION з полем photos, результат не зберігається', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const id = insertRequest({
      status: 'assigned',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
    })

    const fakeJpg = Buffer.from('not a real image at all')
    const inspector1 = await loginAs(app, 'inspector1')
    const res = await inspector1
      .post(`/api/inspector/inspections/${id}/result`)
      .field('needsRepair', 'false')
      .attach('photos', fakeJpg, { filename: 'fake.jpg', contentType: 'image/jpeg' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION')
    expect(res.body.error.details.map((d: { field: string }) => d.field)).toContain('photos')

    const check = await inspector1.get(`/api/inspector/inspections/${id}`)
    expect(check.body.data.status).toBe('assigned')
  })

  it('AC-11.1: повторна спроба змінити вже збережений результат інспектором → 409 WRONG_STATUS; чужий огляд → 404', async () => {
    const inspector1Id = getUserIdByLogin('inspector1')
    const inspector2Id = getUserIdByLogin('inspector2')

    const inspectedId = insertRequest({
      status: 'inspected',
      inspector_id: inspector1Id,
      inspection_date: '2026-12-01',
      needs_repair: 0,
      result_at: '2026-12-01T12:00:00.000Z',
    })
    const otherId = insertRequest({
      status: 'assigned',
      inspector_id: inspector2Id,
      inspection_date: '2026-12-01',
    })

    const inspector1 = await loginAs(app, 'inspector1')

    const repeatRes = await inspector1
      .post(`/api/inspector/inspections/${inspectedId}/result`)
      .field('needsRepair', 'true')
      .field('comment', 'Спроба змінити')
    expect(repeatRes.status).toBe(409)
    expect(repeatRes.body.error.code).toBe('WRONG_STATUS')

    const otherRes = await inspector1
      .post(`/api/inspector/inspections/${otherId}/result`)
      .field('needsRepair', 'false')
    expect(otherRes.status).toBe(404)
  })
})
