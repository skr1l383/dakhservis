import { existsSync } from 'node:fs'
import path from 'node:path'
import { config } from '../config.ts'
import { ROLE } from '../constants.ts'
import { findPhotoWithRequest } from '../models/photoModel.ts'
import type { SessionUser } from '../types/session.ts'
import { AppError } from '../utils/AppError.ts'

export function getPhotoFile(rawId: string, user: SessionUser) {
  if (!/^[a-zA-Z0-9_-]+$/.test(rawId)) throw AppError.notFound('Фото не знайдено')

  const photo = findPhotoWithRequest(rawId)
  if (!photo) throw AppError.notFound('Фото не знайдено')

  // Диспетчер бачить усі фото, інспектор - лише фото призначених йому оглядів (чужий огляд → 404)
  if (user.role !== ROLE.DISPATCHER && (user.role !== ROLE.INSPECTOR || photo.inspector_id !== user.id)) {
    throw AppError.notFound('Фото не знайдено')
  }

  const filePath = path.join(config.uploadsDir, photo.id)
  if (!existsSync(filePath)) throw AppError.notFound('Фото не знайдено')

  return {
    root: path.resolve(config.uploadsDir),
    fileName: photo.id,
    mime: photo.mime,
  }
}
