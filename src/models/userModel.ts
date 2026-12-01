import { getDb } from '../db/connect.ts'
import { ROLE, type Role } from '../constants.ts'

export interface UserRow {
  id: number
  login: string
  password_hash: string
  role: Role
  name: string
}

export interface InspectorOption {
  id: number
  name: string
}

export function findUserByLogin(login: string): UserRow | undefined {
  return getDb().prepare('SELECT * FROM users WHERE login = ?').get(login) as UserRow | undefined
}

export function listInspectors(): InspectorOption[] {
  return getDb()
    .prepare('SELECT id, name FROM users WHERE role = ? ORDER BY name')
    .all(ROLE.INSPECTOR) as unknown as InspectorOption[]
}

export function findInspectorById(id: number): InspectorOption | undefined {
  return getDb()
    .prepare('SELECT id, name FROM users WHERE id = ? AND role = ?')
    .get(id, ROLE.INSPECTOR) as InspectorOption | undefined
}
