// Вхід працівників. У cookie лежить випадковий токен, а в базі лише його sha256:
// навіть з копією бази чужу сесію не підробити.
import crypto from 'node:crypto'
import { ROLE } from '../constants.ts'
import { findUserByLogin } from '../models/userModel.ts'
import { deleteExpiredSessions, deleteSession, findSessionUser, insertSession } from '../models/sessionModel.ts'
import type { SessionUser } from '../types/session.ts'
import { AppError } from '../utils/AppError.ts'
import { now } from '../utils/clock.ts'
import { hashPassword, verifyPassword } from '../utils/password.ts'
import { assertLoginAllowed, recordFailedLogin, recordSuccessfulLogin, throttleKey } from './loginThrottle.ts'

export const SESSION_COOKIE = 'ds_session'
export const SESSION_HOURS = 12

export const HOME_PAGE = {
  [ROLE.DISPATCHER]: '/staff/dispatcher.html',
  [ROLE.INSPECTOR]: '/staff/inspector.html',
} as const

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex')

// Хеш, з яким порівнюємо пароль, коли логіна немає: так відповідь «немає логіна» йде стільки ж,
// скільки «неправильний пароль», і за часом не вгадати, які логіни існують
const dummyHash = hashPassword('dummy-password-for-timing')

/** clientAddress - адреса пристрою, з якого входять: для лічильника невдалих спроб (Р-10, AC-12.7). */
export async function login(loginName: string, password: string, clientAddress: string) {
  const key = throttleKey(clientAddress, loginName)
  assertLoginAllowed(key)

  const user = findUserByLogin(loginName)
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyHash))
  if (!user || !ok) {
    recordFailedLogin(key)
    throw AppError.unauthorized('Неправильний логін або пароль')
  }
  recordSuccessfulLogin(key)

  const current = now()
  deleteExpiredSessions(current.toISOString())
  const token = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(current.getTime() + SESSION_HOURS * 3600_000)
  insertSession(sha256(token), user.id, expiresAt.toISOString())

  return {
    token,
    user: { id: user.id, login: user.login, role: user.role, name: user.name },
    home: HOME_PAGE[user.role],
  }
}

export function logout(token: string | undefined): void {
  if (token) deleteSession(sha256(token))
}

export function userBySession(token: string | undefined): SessionUser | undefined {
  if (!token) return undefined
  return findSessionUser(sha256(token), now().toISOString())
}
