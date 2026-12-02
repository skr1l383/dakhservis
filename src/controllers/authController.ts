import type { Request, Response } from 'express'
import * as authService from '../services/authService.ts'
import { readCookie } from '../utils/cookies.ts'
import { parseLogin } from '../validators/authValidators.ts'
import { noContent, ok } from './respond.ts'

const cookieBase = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.COOKIE_SECURE === '1',
}

export async function login(req: Request, res: Response) {
  const { login, password } = parseLogin(req.body)
  const result = await authService.login(login, password, req.ip ?? req.socket.remoteAddress ?? 'unknown')
  res.cookie(authService.SESSION_COOKIE, result.token, { ...cookieBase, maxAge: authService.SESSION_HOURS * 3600_000 })
  ok(res, { ...result.user, home: result.home })
}

export function logout(req: Request, res: Response) {
  authService.logout(readCookie(req.headers.cookie, authService.SESSION_COOKIE))
  res.clearCookie(authService.SESSION_COOKIE, cookieBase)
  noContent(res)
}

export function me(req: Request, res: Response) {
  ok(res, req.user)
}
