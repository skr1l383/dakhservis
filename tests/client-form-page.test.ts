// Сторінку повністю перевіряє людина в браузері (чек-лист T-17). Тут автоматично перевіряється
// те, що найлегше зламати непомітно: форма надсилає саме ті поля, які чекає API з T-03,
// і біля кожного поля є місце, куди сторінка покладе помилку від сервера.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { MAX_REQUEST_PHOTOS, ROOF_TYPE } from '../src/constants.ts'
import { createTestApp } from './helpers.ts'

let app: Express
let html: string

beforeEach(async () => {
  app = await createTestApp()
  const res = await request(app).get('/')
  expect(res.status).toBe(200)
  html = res.text
})

const API_FIELDS = [
  'clientName',
  'phone',
  'address',
  'roofType',
  'roofTypeOther',
  'description',
  'desiredDate',
  'isUrgent',
  'consent',
  'photos',
]

const tagWithName = (name: string) => html.match(new RegExp(`<(input|select|textarea)[^>]*name="${name}"[^>]*>`))?.[0]

describe('T-04: форма заявки клієнта', () => {
  it('AC-1.1: головна сторінка - це форма заявки, що надсилається на /api/requests', () => {
    expect(html).toMatch(/<form[^>]*id="request-form"/)
    expect(html).toContain('/js/pages/client-form.js')
    const script = fs.readFileSync(path.join(config.publicDir, 'js/pages/client-form.js'), 'utf8')
    expect(script).toContain("'/api/requests'")
  })

  it.each(API_FIELDS)('AC-1.2: у формі є поле %s, яке чекає API', (field) => {
    expect(tagWithName(field)).toBeDefined()
  })

  it.each(API_FIELDS)('AC-1.2: біля поля %s є місце для помилки від сервера', (field) => {
    expect(html).toMatch(new RegExp(`data-error-for="${field}"`))
  })

  it('AC-1.2: типи даху - перемикачі саме з тими значеннями, що приймає сервер', () => {
    const inputs = [...html.matchAll(/<input[^>]*name="roofType"[^>]*>/g)].map((m) => m[0])
    expect(inputs.every((tag) => tag.includes('type="radio"'))).toBe(true)
    expect(inputs.map((tag) => tag.match(/value="([^"]*)"/)?.[1])).toEqual(Object.values(ROOF_TYPE))
  })

  it('AC-1.8: поле фото приймає кілька файлів, лише JPEG і PNG', () => {
    const input = tagWithName('photos') ?? ''
    expect(input).toContain('type="file"')
    expect(input).toContain('multiple')
    expect(input).toContain('accept="image/jpeg,image/png"')
    expect(html).toContain(`data-max-photos="${MAX_REQUEST_PHOTOS}"`)
  })

  it('AC-1.3: галочка згоди - це чекбокс consent', () => {
    expect(tagWithName('consent')).toContain('type="checkbox"')
  })

  it('AC-1.10: позначка «тече» - це чекбокс isUrgent', () => {
    expect(tagWithName('isUrgent')).toContain('type="checkbox"')
  })

  it('AC-1.12: телефон набирається цифровою клавіатурою телефона', () => {
    const input = tagWithName('phone') ?? ''
    expect(input).toContain('type="tel"')
    expect(input).toContain('autocomplete="tel"')
  })

  it('AC-1.1: є місце, де клієнт побачить номер своєї заявки', () => {
    expect(html).toMatch(/id="request-number"/)
  })

  it('Інші вимоги: сторінка розрахована на смартфон', () => {
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">')
  })
})
