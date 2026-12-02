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

// Ліміти текстової частини форми (T-19): форма заявки має 9 полів, найдовше - опис до 2000
// символів (до ~8 КБ у UTF-8). Запас є, а тисячі полів чи мегабайтні тексти в памʼять не потраплять.
const MAX_TEXT_FIELDS = 30
const MAX_TEXT_FIELD_BYTES = 16 * 1024
const MAX_PARTS = 40

const FORM_TOO_BIG = AppError.validation([{ field: 'body', message: 'Забагато даних у формі' }])
const FORM_BROKEN = AppError.validation([{ field: 'body', message: 'Не вдалося прочитати надіслану форму, спробуйте ще раз' }])

export function uploadPhotos(maxCount: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_PHOTO_SIZE_BYTES,
      files: maxCount,
      fields: MAX_TEXT_FIELDS,
      fieldSize: MAX_TEXT_FIELD_BYTES,
      parts: MAX_PARTS,
    },
  }).array('photos', maxCount)

  return (req, res, next) => {
    upload(req, res, (err) => {
      if (!err) {
        next()
        return
      }
      if (err instanceof multer.MulterError) {
        switch (err.code) {
          case 'LIMIT_FILE_SIZE':
            next(AppError.validation([{ field: 'photos', message: 'Розмір кожного фото не може перевищувати 10 МБ' }]))
            return
          case 'LIMIT_FILE_COUNT':
          case 'LIMIT_UNEXPECTED_FILE':
            next(AppError.validation([{ field: 'photos', message: `Можна додати не більше ${maxCount} фото` }]))
            return
          case 'LIMIT_FIELD_COUNT':
          case 'LIMIT_FIELD_VALUE':
          case 'LIMIT_FIELD_KEY':
          case 'LIMIT_PART_COUNT':
            next(FORM_TOO_BIG)
            return
          default:
            next(FORM_BROKEN)
            return
        }
      }
      // Решта помилок тут - від розбору форми (немає межі, форма обірвана): це помилка
      // запиту клієнта, а не збій сервера, тож 400, а не 500 (T-19)
      next(FORM_BROKEN)
    })
  }
}
