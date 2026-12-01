import { getDb } from '../db/connect.ts'
import type { Role } from '../constants.ts'

export interface UserRow {
  id: number
  login: string
  password_hash: string
  role: Role
  name: string
}

export function findUserByLogin(login: string): UserRow | undefined {
  return getDb().prepare('SELECT * FROM users WHERE login = ?').get(login) as UserRow | undefined
}
