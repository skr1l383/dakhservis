// Сторінку статусу повністю перевіряє людина (чек-лист T-17). Автоматично - те, що легко
// зламати непомітно: поля збігаються з API з T-05, і на сторінку ведуть посилання.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { createTestApp } from './helpers.ts'

let app: Express
let html: string

beforeEach(async () => {
  app = await createTestApp()
  const res = await request(app).get('/status.html')
  expect(res.status).toBe(200)
  html = res.text
})

const tagWithName = (name: string) => html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0]

describe('T-05: сторінка статусу заявки', () => {
  it('AC-2.1: форма шукає заявку через /api/requests/status', () => {
    expect(html).toMatch(/<form[^>]*id="status-form"/)
    expect(html).toContain('/js/pages/status.js')
    const script = fs.readFileSync(path.join(config.publicDir, 'js/pages/status.js'), 'utf8')
    expect(script).toContain("'/api/requests/status'")
  })

  it.each(['number', 'phone'])('AC-2.1: є поле %s і місце для його помилки', (field) => {
    expect(tagWithName(field)).toBeDefined()
    expect(html).toContain(`data-error-for="${field}"`)
  })

  it('AC-2.6: телефон набирається цифровою клавіатурою', () => {
    expect(tagWithName('phone')).toContain('type="tel"')
  })

  it('AC-2.1: номер набирається цифровою клавіатурою', () => {
    expect(tagWithName('number')).toContain('inputmode="numeric"')
  })

  it('AC-2.1: з головної сторінки є посилання на статус', async () => {
    const index = await request(app).get('/')
    expect(index.text).toContain('href="/status.html"')
  })

  it('AC-2.1: після подачі заявки є перехід до її статусу', () => {
    const script = fs.readFileSync(path.join(config.publicDir, 'js/pages/client-form.js'), 'utf8')
    expect(script).toContain('/status.html?number=')
  })

  it('AC-3.1: на сторінці статусу є кнопка скасування з підтвердженням, що звертається до /api/requests/cancel', () => {
    expect(html).toMatch(/id="cancel-btn"/)
    expect(html).toMatch(/id="cancel-confirm"/)
    const script = fs.readFileSync(path.join(config.publicDir, 'js/pages/status.js'), 'utf8')
    expect(script).toContain("'/api/requests/cancel'")
  })

  it('Інші вимоги: сторінка розрахована на смартфон', () => {
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">')
  })
})
