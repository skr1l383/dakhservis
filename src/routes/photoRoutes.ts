import { Router } from 'express'
import * as photoController from '../controllers/photoController.ts'

// Вхід перевірено на групі; хто саме має право на конкретне фото, вирішує photoService
export const photoRoutes = Router()

photoRoutes.get('/:id', photoController.getById)
