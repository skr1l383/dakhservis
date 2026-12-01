import type { Request, Response } from 'express'
import * as requestService from '../services/requestService.ts'
import { created } from './respond.ts'

/** Заявка від клієнта: без входу, тому автора немає. */
export function create(req: Request, res: Response) {
  created(res, requestService.createRequest(req.body, req.files, null))
}
