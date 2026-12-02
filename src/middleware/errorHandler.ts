import type { ErrorRequestHandler, RequestHandler } from 'express'
import { AppError } from '../utils/AppError.ts'

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(AppError.notFound())

/**
 * Помилки розбору тіла запиту (express.json) - це помилки клієнта, а не сервера (T-19):
 * завелике тіло, невідоме кодування, зламаний JSON. Інакше вони ставали б 500.
 */
function bodyParserError(error: { type?: string; status?: number; expose?: boolean }): AppError | null {
  if (!error?.type || !error.expose) return null
  switch (error.type) {
    case 'entity.too.large':
      return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Запит завеликий')
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Непідтримуване кодування запиту')
    case 'entity.parse.failed':
      return AppError.validation([{ field: 'body', message: 'Запит містить зламаний JSON' }])
    default:
      return error.status && error.status >= 400 && error.status < 500
        ? AppError.validation([{ field: 'body', message: 'Не вдалося прочитати запит' }])
        : null
  }
}

/** Єдине місце, де будь-яка помилка перетворюється на відповідь { error: { code, message, details } }. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let appError: AppError
  if (error instanceof AppError) {
    appError = error
  } else {
    const clientError = bodyParserError(error)
    if (clientError) {
      appError = clientError
    } else {
      console.error(error)
      appError = new AppError(500, 'INTERNAL', 'Щось пішло не так, спробуйте ще раз')
    }
  }
  if (appError.retryAfterSeconds) res.set('Retry-After', String(appError.retryAfterSeconds))
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
    },
  })
}
