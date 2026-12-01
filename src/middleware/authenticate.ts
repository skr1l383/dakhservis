import type { RequestHandler } from 'express'
import { SESSION_COOKIE, userBySession } from '../services/authService.ts'
import { AppError } from '../utils/AppError.ts'
import { readCookie } from '../utils/cookies.ts'

/** Підставляє req.user, якщо працівник увійшов; нікого не зупиняє. */
export const loadUser: RequestHandler = (req, _res, next) => {
  req.user = userBySession(readCookie(req.headers.cookie, SESSION_COOKIE))
  next()
}

/** Без входу далі не пускає: 401. */
export const authenticate: RequestHandler = (req, res, next) => {
  loadUser(req, res, () => (req.user ? next() : next(AppError.unauthorized())))
}
