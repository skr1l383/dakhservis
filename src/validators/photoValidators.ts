// Спільна перевірка фото для заявки (до 5) і результату огляду (до 10).
// Кількість і розмір обрізає ще multer (middleware/upload.ts); тут - формат за першими
// байтами файлу, бо розширення і Content-Type надсилає браузер, і їм не можна вірити.
import { detectImageMime } from '../middleware/upload.ts'
import type { FieldIssue } from '../utils/AppError.ts'

export interface ValidatedPhoto {
  buffer: Buffer
  mime: 'image/jpeg' | 'image/png'
  size: number
}

export function validatePhotos(issues: FieldIssue[], rawFiles: unknown, maxCount: number): ValidatedPhoto[] {
  const files = Array.isArray(rawFiles) ? (rawFiles as Express.Multer.File[]) : []
  if (files.length > maxCount) {
    issues.push({ field: 'photos', message: `Можна додати не більше ${maxCount} фото` })
    return []
  }

  const photos: ValidatedPhoto[] = []
  for (const file of files) {
    const mime = detectImageMime(file.buffer)
    if (!mime) {
      issues.push({ field: 'photos', message: `Файл «${file.originalname}» не є фото JPEG чи PNG` })
      return []
    }
    photos.push({ buffer: file.buffer, mime, size: file.size })
  }
  return photos
}
