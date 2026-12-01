import { Router } from 'express'
import * as controller from '../controllers/authController.ts'
import { authenticate } from '../middleware/authenticate.ts'

export const authRoutes = Router()

authRoutes.post('/login', controller.login)
authRoutes.post('/logout', controller.logout)
authRoutes.get('/me', authenticate, controller.me)
