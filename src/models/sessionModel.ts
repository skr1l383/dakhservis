import { getDb } from '../db/connect.ts'
import type { SessionUser } from '../types/session.ts'

export function insertSession(tokenHash: string, userId: number, expiresAt: string): void {
  getDb().prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(tokenHash, userId, expiresAt)
}

export function findSessionUser(tokenHash: string, nowIso: string): SessionUser | undefined {
  return getDb()
    .prepare(
      `SELECT u.id, u.login, u.role, u.name FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash, nowIso) as SessionUser | undefined
}

export function deleteSession(tokenHash: string): void {
  getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
}

export function deleteExpiredSessions(nowIso: string): void {
  getDb().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso)
}
