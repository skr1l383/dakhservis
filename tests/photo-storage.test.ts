import fs from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { config } from '../src/config.ts'
import { getDb } from '../src/db/connect.ts'
import { persistWithPhotos } from '../src/services/photoStorage.ts'
import { MINIMAL_JPEG, MINIMAL_PNG, insertRequest } from './fixtures.ts'
import { createTestApp } from './helpers.ts'

beforeEach(async () => {
  await createTestApp()
})

const photos = [
  { buffer: MINIMAL_JPEG, mime: 'image/jpeg' as const, size: MINIMAL_JPEG.length },
  { buffer: MINIMAL_PNG, mime: 'image/png' as const, size: MINIMAL_PNG.length },
]
const storedFiles = () => (fs.existsSync(config.uploadsDir) ? fs.readdirSync(config.uploadsDir) : [])
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

describe('Збереження фото разом із заявкою', () => {
  it('AC-1.8 / AC-9.4: заявка і її фото зберігаються разом', () => {
    const id = persistWithPhotos(photos, 'request', '2026-12-01T08:00:00.000Z', () => insertRequest())
    expect(count('requests')).toBe(1)
    expect(getDb().prepare('SELECT request_id, kind FROM photos').all()).toEqual([
      { request_id: id, kind: 'request' },
      { request_id: id, kind: 'request' },
    ])
    expect(storedFiles()).toHaveLength(2)
  })

  it('AC-1.8 / AC-9.4: якщо запис у базу зірвався, не лишається ні заявки, ні файлів', () => {
    // Заявка вставляється, а записи фото падають на неіснуючому request_id → відкат усього
    expect(() =>
      persistWithPhotos(photos, 'request', '2026-12-01T08:00:00.000Z', () => {
        insertRequest()
        return 999_999
      }),
    ).toThrow()

    expect(count('requests')).toBe(0)
    expect(count('photos')).toBe(0)
    expect(storedFiles()).toHaveLength(0)
  })

  it('AC-1.11: без фото на диск нічого не пишеться', () => {
    persistWithPhotos([], 'request', '2026-12-01T08:00:00.000Z', () => insertRequest())
    expect(storedFiles()).toHaveLength(0)
  })
})
