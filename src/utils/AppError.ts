export interface FieldIssue {
  field: string
  message: string
}

/** Помилка з HTTP-кодом і машинним кодом з plan.md. Відповідь з неї формує лише errorHandler. */
export class AppError extends Error {
  readonly status: number
  readonly code: string
  readonly details: FieldIssue[] | undefined
  /** Для 429: через скільки секунд можна спробувати знову (заголовок Retry-After). */
  readonly retryAfterSeconds: number | undefined

  constructor(status: number, code: string, message: string, details?: FieldIssue[], retryAfterSeconds?: number) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
    this.retryAfterSeconds = retryAfterSeconds
  }

  static validation(details: FieldIssue[]) {
    return new AppError(400, 'VALIDATION', 'Перевірте заповнені поля', details)
  }
  static unauthorized(message = 'Потрібно увійти') {
    return new AppError(401, 'UNAUTHORIZED', message)
  }
  static forbidden(message = 'Немає доступу') {
    return new AppError(403, 'FORBIDDEN', message)
  }
  static notFound(message = 'Не знайдено') {
    return new AppError(404, 'NOT_FOUND', message)
  }
  static conflict(code: string, message: string) {
    return new AppError(409, code, message)
  }
  static tooManyAttempts(message: string, retryAfterSeconds: number) {
    return new AppError(429, 'TOO_MANY_ATTEMPTS', message, undefined, retryAfterSeconds)
  }
}
