import type { Request, Response } from 'express'
import * as dispatcherRequestService from '../services/dispatcherRequestService.ts'
import { ok } from './respond.ts'

export function list(req: Request, res: Response) {
  ok(res, dispatcherRequestService.listRequests(req.query))
}

export function getById(req: Request, res: Response) {
  ok(res, dispatcherRequestService.getRequestById(String(req.params.id ?? '')))
}

export function assign(req: Request, res: Response) {
  ok(res, dispatcherRequestService.assignRequestToInspector(String(req.params.id ?? ''), req.body))
}

export function cancel(req: Request, res: Response) {
  ok(res, dispatcherRequestService.cancelByDispatcher(String(req.params.id ?? ''), req.body))
}

export function correctResult(req: Request, res: Response) {
  ok(res, dispatcherRequestService.correctResult(String(req.params.id ?? ''), req.body))
}

export function setUrgent(req: Request, res: Response) {
  ok(res, dispatcherRequestService.setUrgency(String(req.params.id ?? ''), req.body))
}
