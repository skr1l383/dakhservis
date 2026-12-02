// T-17: демо-дані. Перевіряємо, що вони проходять ті самі правила, що й справжні заявки:
// на демо не має бути станів, які сервіс сам ніколи б не створив.
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { MAX_INSPECTIONS_PER_DAY, STATUS } from '../src/constants.ts'
import { getDb } from '../src/db/connect.ts'
import { DEMO_LOOKUP, seedDemo } from '../src/db/seedDemo.ts'
import { isWorkday } from '../src/utils/dates.ts'
import { normalizePhone } from '../src/utils/phone.ts'
import { createTestApp, loginAs, setNow } from './helpers.ts'

let app: Express

// Середа 02.12.2026, 11:00 за Києвом
beforeEach(async () => {
  app = await createTestApp()
  setNow('2026-12-02T11:00:00+02:00')
  seedDemo()
})

type Row = Record<string, string | number | null>
const rows = () => getDb().prepare('SELECT * FROM requests ORDER BY id').all() as Row[]

describe('T-17: демо-дані', () => {
  it('AC-5.1: є заявки в усіх статусах, нумерація з 1', () => {
    const all = rows()
    expect(all.length).toBeGreaterThanOrEqual(10)
    expect(all[0]!.id).toBe(1)
    expect(new Set(all.map((r) => r.status))).toEqual(new Set(Object.values(STATUS)))
  })

  it('AC-5.2 / AC-5.3 / AC-4.1 / AC-11.2 / AC-7.1 / AC-3.3: показано всі особливі випадки', () => {
    const all = rows()
    expect(all.some((r) => r.status === 'new' && r.is_urgent === 1)).toBe(true)
    expect(all.some((r) => r.status === 'new' && r.missed_comment)).toBe(true)
    expect(all.some((r) => r.created_by_user_id !== null)).toBe(true)
    expect(all.some((r) => r.status === 'inspected' && r.needs_repair === 1)).toBe(true)
    expect(all.some((r) => r.status === 'inspected' && r.needs_repair === 0)).toBe(true)
    expect(all.some((r) => r.result_corrected_at)).toBe(true)
    expect(all.some((r) => r.status === 'cancelled' && r.cancelled_by === 'dispatcher' && r.cancel_reason)).toBe(true)
    expect(all.some((r) => r.status === 'cancelled' && r.cancelled_by === 'client' && !r.cancel_reason)).toBe(true)
  })

  it('AC-1.1: кожна заявка має всі обовʼязкові поля, згоду і телефон у форматі +380', () => {
    for (const r of rows()) {
      for (const field of ['client_name', 'phone', 'address', 'roof_type', 'description', 'desired_date']) {
        expect(r[field], `${field} у заявці ${r.id}`).toBeTruthy()
      }
      expect(r.consent).toBe(1)
      expect(normalizePhone(String(r.phone))).toBe(r.phone)
      if (r.roof_type === 'other') expect(r.roof_type_other).toBeTruthy()
    }
  })

  it('AC-1.7 / AC-6.6: бажані дати й дати оглядів - лише робочі дні', () => {
    for (const r of rows()) {
      expect(isWorkday(String(r.desired_date)), `бажана дата заявки ${r.id}`).toBe(true)
      if (r.inspection_date) expect(isWorkday(String(r.inspection_date)), `дата огляду заявки ${r.id}`).toBe(true)
    }
  })

  it('Модель даних: інспектор і дата є лише в призначених і проведених; результат - лише в проведених', () => {
    for (const r of rows()) {
      const hasInspection = r.status === 'assigned' || r.status === 'inspected'
      expect(r.inspector_id !== null, `інспектор у заявці ${r.id}`).toBe(hasInspection)
      expect(r.inspection_date !== null, `дата огляду в заявці ${r.id}`).toBe(hasInspection)
      expect(r.needs_repair !== null, `висновок у заявці ${r.id}`).toBe(r.status === 'inspected')
      expect(r.cancelled_by !== null, `скасування в заявці ${r.id}`).toBe(r.status === 'cancelled')
      if (r.needs_repair === 1) expect(r.result_comment).toBeTruthy()
    }
  })

  it('AC-6.3: в жодного інспектора немає понад 4 огляди на день', () => {
    const load = getDb()
      .prepare(
        `SELECT inspector_id, inspection_date, COUNT(*) AS n FROM requests
         WHERE status IN ('assigned', 'inspected') GROUP BY inspector_id, inspection_date`,
      )
      .all() as { n: number }[]
    for (const { n } of load) expect(n).toBeLessThanOrEqual(MAX_INSPECTIONS_PER_DAY)
  })

  it('AC-1.1: жодна заявка не подана в майбутньому', () => {
    const now = new Date('2026-12-02T09:00:00.000Z').getTime()
    for (const r of rows()) expect(new Date(String(r.created_at)).getTime()).toBeLessThanOrEqual(now)
  })

  it('AC-8.1 / AC-8.2: інспектор 1 сьогодні бачить свої огляди, термінові першими', async () => {
    const inspector = await loginAs(app, 'inspector1')
    const list = (await inspector.get('/api/inspector/inspections')).body.data as { isUrgent: boolean }[]
    expect(list.length).toBeGreaterThanOrEqual(2)
    expect(list[0]!.isUrgent).toBe(true)
  })

  it('AC-2.1: заявки зі сценарію демо знаходяться за номером і телефоном', async () => {
    for (const { number, phone, statusText } of DEMO_LOOKUP) {
      const res = await request(app).post('/api/requests/status').send({ number, phone })
      expect(res.status, `заявка № ${number}`).toBe(200)
      expect(res.body.data.statusText).toMatch(statusText)
    }
  })

  it('T-17: повторний запуск починає демо з того самого стану', () => {
    const before = rows().map((r) => [r.id, r.status, r.client_name])
    getDb().prepare("UPDATE requests SET status = 'cancelled', cancelled_by = 'client' WHERE id = 1").run()
    seedDemo()
    expect(rows().map((r) => [r.id, r.status, r.client_name])).toEqual(before)
  })
})
