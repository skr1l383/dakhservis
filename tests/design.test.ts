// T-18: вигляд перевіряє людина (чек-лист demo.md). Автоматично - лише те, що легко
// зламати непомітно: кожна сторінка підключає іконку й manifest, файли на місці,
// і позначки статусів мають клас кольору.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { config } from '../src/config.ts'
import { createTestApp, loginAs } from './helpers.ts'

let app: Express
beforeEach(async () => {
  app = await createTestApp()
})

const read = (file: string) => fs.readFileSync(path.join(config.publicDir, file), 'utf8')

const PUBLIC_PAGES = ['/', '/status.html', '/login.html']
const STAFF_PAGES = [
  ['dispatcher', '/staff/dispatcher.html'],
  ['dispatcher', '/staff/new-request.html'],
  ['inspector1', '/staff/inspector.html'],
] as const

async function allPages() {
  const pages: [string, string][] = []
  for (const url of PUBLIC_PAGES) pages.push([url, (await request(app).get(url)).text])
  for (const [login, url] of STAFF_PAGES) pages.push([url, (await (await loginAs(app, login)).get(url)).text])
  return pages
}

describe('T-18: іконка і «Додати на головний екран»', () => {
  it('Інші вимоги: кожна сторінка підключає іконку, manifest і колір теми', async () => {
    for (const [url, html] of await allPages()) {
      expect(html, url).toContain('<link rel="icon" href="/img/icon.svg" type="image/svg+xml">')
      expect(html, url).toContain('<link rel="manifest" href="/manifest.webmanifest">')
      expect(html, url).toContain('<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">')
      expect(html, url).toContain('<meta name="theme-color" content="#c2410c">')
    }
  })

  it('Інші вимоги: manifest відкриває сервіс на весь екран, усі іконки існують', async () => {
    const res = await request(app).get('/manifest.webmanifest')
    expect(res.status).toBe(200)
    const manifest = JSON.parse(res.text)
    expect(manifest).toMatchObject({ name: 'ДахСервіс', start_url: '/', display: 'standalone', lang: 'uk' })
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    for (const icon of manifest.icons) {
      const file = await request(app).get(icon.src)
      expect(file.status, icon.src).toBe(200)
    }
    for (const src of ['/img/icon.svg', '/img/apple-touch-icon.png']) {
      expect((await request(app).get(src)).status, src).toBe(200)
    }
  })

  it('Інші вимоги: PNG-іконки справді PNG потрібного розміру', () => {
    for (const [file, size] of [['img/icon-192.png', 192], ['img/icon-512.png', 512], ['img/icon-maskable-512.png', 512], ['img/apple-touch-icon.png', 180]] as const) {
      const png = fs.readFileSync(path.join(config.publicDir, file))
      expect(png.subarray(0, 8).toString('hex'), file).toBe('89504e470d0a1a0a')
      expect(png.readUInt32BE(16), `${file} ширина`).toBe(size)
      expect(png.readUInt32BE(20), `${file} висота`).toBe(size)
    }
  })
})

describe('T-18: позначки статусів', () => {
  it.each(['js/pages/dispatcher.js', 'js/pages/inspector.js'])(
    'AC-5.1 / AC-8.1: у %s позначка статусу має клас кольору badge-<статус>',
    (file) => {
      expect(read(file)).toContain('`badge badge-${item.status}`')
    },
  )

  it('AC-5.1: закриті заявки в списку диспетчера приглушені, смуга «термінова» лише в активних', () => {
    const source = read('js/pages/dispatcher.js')
    expect(source).toContain("item.status === 'inspected' || item.status === 'cancelled'")
    expect(source).toContain('closed')
  })
})
