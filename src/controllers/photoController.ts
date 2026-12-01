import type { Request, Response } from 'express'
import * as photoService from '../services/photoService.ts'

export function getById(req: Request, res: Response) {
  const { root, fileName, mime } = photoService.getPhotoFile(String(req.params.id ?? ''), req.user!)
  res.type(mime)
  res.set('X-Content-Type-Options', 'nosniff')
  res.sendFile(fileName, { root })
}
