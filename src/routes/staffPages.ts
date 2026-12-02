// Сторінки працівників у public/staff/ віддаються лише після перевірки входу і ролі.
// Маршрут /staff у Express не залежить від регістру, тому /STAFF/... теж проходить через перевірку.
import path from 'node:path'
import express, { Router } from 'express'
import { config } from '../config.ts'
import { ROLE, type Role } from '../constants.ts'
import { loadUser } from '../middleware/authenticate.ts'

const PAGE_ROLE: Record<string, Role> = {
  '/dispatcher.html': ROLE.DISPATCHER,
  '/inspector.html': ROLE.INSPECTOR,
  '/new-request.html': ROLE.DISPATCHER,
}

export const staffPages = Router()

staffPages.use(loadUser, (req, res) => {
  const role = PAGE_ROLE[req.path.toLowerCase()]
  if (!role) {
    res.status(404).send('Сторінку не знайдено')
    return
  }
  if (!req.user) {
    res.redirect(302, '/login.html')
    return
  }
  if (req.user.role !== role) {
    res.status(403).send('Немає доступу до цієї сторінки')
    return
  }
  res.set('Cache-Control', 'no-store')
  res.sendFile(path.join(config.publicDir, 'staff', path.basename(req.path).toLowerCase()))
})

// Підключається перед загальною роздачею public/, щоб та не віддала ці файли в обхід перевірки
export const serveStaffPages = (app: express.Express) => app.use('/staff', staffPages)
