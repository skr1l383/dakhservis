import { AppError, type FieldIssue } from '../utils/AppError.ts'
import { requiredText } from './common.ts'

export function parseLogin(body: unknown): { login: string; password: string } {
  const input = (body ?? {}) as Record<string, unknown>
  const issues: FieldIssue[] = []
  const login = requiredText(issues, input.login, 'login', 'Введіть логін', 100)
  // Пароль не обрізаємо: пробіли можуть бути його частиною
  const password = typeof input.password === 'string' ? input.password : ''
  if (!password) issues.push({ field: 'password', message: 'Введіть пароль' })
  if (issues.length) throw AppError.validation(issues)
  return { login, password }
}
