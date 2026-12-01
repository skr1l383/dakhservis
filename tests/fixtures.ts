import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach } from 'vitest'
import { config } from '../src/config.ts'
import { getDb } from '../src/db/connect.ts'

const createdFiles: string[] = []

afterEach(() => {
  while (createdFiles.length > 0) {
    const file = createdFiles.pop()
    if (file) fs.rmSync(file, { force: true })
  }
})

export const MINIMAL_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
])

export const MINIMAL_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
])

export function getUserIdByLogin(login: string): number {
  const row = getDb().prepare('SELECT id FROM users WHERE login = ?').get(login) as { id: number } | undefined
  if (!row) throw new Error(`Користувача ${login} не знайдено`)
  return row.id
}

export function insertRequest(overrides: Record<string, unknown> = {}): number {
  const row = {
    client_name: 'Іван Петренко',
    phone: '+380671234567',
    address: 'Київ, вул. Садова, 1',
    roof_type: 'slate',
    description: 'Протікає над кухнею',
    desired_date: '2026-12-03',
    is_urgent: 0,
    consent: 1,
    created_at: '2026-12-01T09:00:00.000Z',
    status: 'new',
    ...overrides,
  }
  const cols = Object.keys(row)
  const result = getDb()
    .prepare(`INSERT INTO requests (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .run(...(Object.values(row) as (string | number | null)[]))
  return Number(result.lastInsertRowid)
}

export interface PhotoOverrides {
  id?: string
  kind?: 'request' | 'result'
  mime?: 'image/jpeg' | 'image/png'
  bytes?: Buffer
  created_at?: string
}

export function insertPhoto(requestId: number, overrides: PhotoOverrides = {}): string {
  const mime = overrides.mime ?? 'image/jpeg'
  const bytes = overrides.bytes ?? (mime === 'image/png' ? MINIMAL_PNG : MINIMAL_JPEG)
  const id = overrides.id ?? crypto.randomBytes(8).toString('hex')
  const kind = overrides.kind ?? 'request'
  const createdAt = overrides.created_at ?? '2026-12-01T09:00:00.000Z'

  fs.mkdirSync(config.uploadsDir, { recursive: true })
  const filePath = path.join(config.uploadsDir, id)
  fs.writeFileSync(filePath, bytes)
  createdFiles.push(filePath)

  getDb()
    .prepare('INSERT INTO photos (id, request_id, kind, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, requestId, kind, mime, bytes.length, createdAt)

  return id
}
