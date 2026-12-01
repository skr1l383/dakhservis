import type { ErrorRequestHandler, RequestHandler } from 'express'
import { AppError } from '../utils/AppError.ts'

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(AppError.notFound())

/** Єдине місце, де будь-яка помилка перетворюється на відповідь { error: { code, message, details } }. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let appError: AppError
  if (error instanceof AppError) {
    appError = error
  } else if (error?.type === 'entity.parse.failed') {
    appError = AppError.validation([{ field: 'body', message: 'Запит містить зламаний JSON' }])
  } else {
    console.error(error)
    appError = new AppError(500, 'INTERNAL', 'Щось пішло не так, спробуйте ще раз')
  }
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details ? { details: appError.details } : {}),
    },
  })
}
