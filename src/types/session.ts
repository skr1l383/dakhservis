import type { Role } from '../constants.ts'

export interface SessionUser {
  id: number
  login: string
  role: Role
  name: string
}
