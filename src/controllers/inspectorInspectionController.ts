import type { Request, Response } from 'express'
import * as inspectorInspectionService from '../services/inspectorInspectionService.ts'
import { ok } from './respond.ts'

export function list(req: Request, res: Response) {
  const date = typeof req.query.date === 'string' ? req.query.date : undefined
  ok(res, inspectorInspectionService.listMyInspections(req.user!.id, date))
}

export function getById(req: Request, res: Response) {
  ok(res, inspectorInspectionService.getMyInspectionById(String(req.params.id ?? ''), req.user!.id))
}

export function submitResult(req: Request, res: Response) {
  ok(
    res,
    inspectorInspectionService.submitInspectionResult(
      String(req.params.id ?? ''),
      req.user!.id,
      req.body,
      req.files,
    ),
  )
}

export function markMissed(req: Request, res: Response) {
  ok(
    res,
    inspectorInspectionService.markInspectionAsMissed(
      String(req.params.id ?? ''),
      req.user!.id,
      req.body,
    ),
  )
}
