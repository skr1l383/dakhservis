import type { RequestHandler } from 'express'
import multer from 'multer'
import { MAX_PHOTO_SIZE_BYTES } from '../constants.ts'
import { AppError } from '../utils/AppError.ts'

/** Перевіряє формат за першими байтами файлу, а не за розширенням чи заголовком. */
export function detectImageMime(buffer: Buffer): 'image/jpeg' | 'image/png' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }
  return null
}

export function uploadPhotos(maxCount: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_SIZE_BYTES, files: maxCount },
  }).array('photos', maxCount)

  return (req, res, next) => {
    upload(req, res, (err) => {
      if (!err) {
        next()
        return
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          next(AppError.validation([{ field: 'photos', message: 'Розмір кожного фото не може перевищувати 10 МБ' }]))
          return
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          next(AppError.validation([{ field: 'photos', message: `Можна додати не більше ${maxCount} фото` }]))
          return
        }
        next(AppError.validation([{ field: 'photos', message: 'Помилка завантаження фото' }]))
        return
      }
      next(err)
    })
  }
}
