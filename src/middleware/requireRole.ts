import type { RequestHandler } from 'express'
import type { Role } from '../constants.ts'
import { AppError } from '../utils/AppError.ts'

/** Ставиться після authenticate. Роль не та → 403. */
export const requireRole =
  (role: Role): RequestHandler =>
  (req, _res, next) =>
    next(req.user?.role === role ? undefined : AppError.forbidden())
