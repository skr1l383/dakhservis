import type { Request, Response } from 'express'
import * as inspectorService from '../services/inspectorService.ts'
import { ok } from './respond.ts'

export function list(_req: Request, res: Response) {
  ok(res, inspectorService.getInspectors())
}
