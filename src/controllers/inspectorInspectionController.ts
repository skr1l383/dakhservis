import type { Request, Response } from 'express'
import * as inspectorInspectionService from '../services/inspectorInspectionService.ts'
import { ok } from './respond.ts'

export function list(req: Request, res: Response) {
  ok(res, inspectorInspectionService.listMyInspections(req.user!.id))
}

export function getById(req: Request, res: Response) {
  ok(res, inspectorInspectionService.getMyInspectionById(String(req.params.id ?? ''), req.user!.id))
}
