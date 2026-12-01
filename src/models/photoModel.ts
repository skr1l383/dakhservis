import { getDb } from '../db/connect.ts'

export interface PhotoRow {
  id: string
  request_id: number
  kind: string
  mime: string
  size: number
  created_at: string
}

export interface PhotoAccessRow extends PhotoRow {
  inspector_id: number | null
}

export function listPhotosByRequestId(requestId: number): PhotoRow[] {
  return getDb()
    .prepare(
      `SELECT id, request_id, kind, mime, size, created_at
       FROM photos
       WHERE request_id = ?
       ORDER BY created_at ASC, id ASC`,
    )
    .all(requestId) as unknown as PhotoRow[]
}

export function findPhotoWithRequest(id: string): PhotoAccessRow | undefined {
  return getDb()
    .prepare(
      `SELECT p.id, p.request_id, p.kind, p.mime, p.size, p.created_at, r.inspector_id
       FROM photos p
       JOIN requests r ON r.id = p.request_id
       WHERE p.id = ?`,
    )
    .get(id) as PhotoAccessRow | undefined
}

export function insertPhotoRecord(photo: PhotoRow): void {
  getDb()
    .prepare('INSERT INTO photos (id, request_id, kind, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(photo.id, photo.request_id, photo.kind, photo.mime, photo.size, photo.created_at)
}
