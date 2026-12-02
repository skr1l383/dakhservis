// Збереження фото разом із заявкою (T-03) чи результатом огляду (T-12), plan.md «Збереження фото».
// Файли пишемо до транзакції, бо запис файлу не відкотиш разом з базою; якщо транзакція
// не вдалася, видаляємо записані файли самі. Так не буває ні заявки без файлів, ні файлів без заявки.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.ts'
import type { PhotoKind } from '../constants.ts'
import { transaction } from '../db/connect.ts'
import { insertPhotoRecord } from '../models/photoModel.ts'
import type { ValidatedPhoto } from '../validators/photoValidators.ts'

/**
 * Записує фото на диск, а потім в одній транзакції виконує save() і додає записи про фото
 * до заявки, номер якої повернув save(). Повертає цей номер.
 */
export function persistWithPhotos(
  photos: ValidatedPhoto[],
  kind: PhotoKind,
  createdAt: string,
  save: () => number,
): number {
  const written: { id: string; filePath: string; photo: ValidatedPhoto }[] = []
  try {
    if (photos.length > 0) fs.mkdirSync(config.uploadsDir, { recursive: true })
    for (const photo of photos) {
      // Ім'я файлу випадкове: його не вгадати, і воно не залежить від того, як файл назвав клієнт
      const id = crypto.randomBytes(12).toString('hex')
      const filePath = path.join(config.uploadsDir, id)
      fs.writeFileSync(filePath, photo.buffer)
      written.push({ id, filePath, photo })
    }

    return transaction(() => {
      const requestId = save()
      for (const { id, photo } of written) {
        insertPhotoRecord({ id, request_id: requestId, kind, mime: photo.mime, size: photo.size, created_at: createdAt })
      }
      return requestId
    })
  } catch (error) {
    for (const { filePath } of written) fs.rmSync(filePath, { force: true })
    throw error
  }
}
