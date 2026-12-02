import type { Request, Response } from 'express'
import * as requestService from '../services/requestService.ts'
import { created, ok } from './respond.ts'

/** Заявка від клієнта: без входу, тому автора немає. */
export function create(req: Request, res: Response) {
  created(res, requestService.createRequest(req.body, req.files, null))
}

/** Заявка за дзвінком (T-07): автор - диспетчер, що увійшов; роль уже перевірена на групі маршрутів. */
export function createByDispatcher(req: Request, res: Response) {
  created(res, requestService.createRequest(req.body, req.files, req.user!.id))
}

/** Статус заявки за номером і телефоном. */
export function status(req: Request, res: Response) {
  ok(res, requestService.getStatusForClient(req.body))
}

/** Скасування заявки клієнтом за номером і телефоном. */
export function cancel(req: Request, res: Response) {
  ok(res, requestService.cancelByClient(req.body))
}
