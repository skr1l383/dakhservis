// Сторінки працівників у public/staff/ віддаються лише після перевірки входу і ролі.
//
// Перевіряємо не текст адреси, а файл, до якого вона веде: роздача статики розкодовує %xx,
// прибирає «..» і «//», а на Windows ще й не розрізняє регістр і приймає зворотну риску.
// Тому будь-який запис адреси, що веде в public/staff/, проходить через перевірку (T-19, AC-12.3).
import path from 'node:path'
import type express from 'express'
import type { RequestHandler } from 'express'
import { config } from '../config.ts'
import { ROLE, type Role } from '../constants.ts'
import { loadUser } from '../middleware/authenticate.ts'

const PAGE_ROLE: Record<string, Role> = {
  'dispatcher.html': ROLE.DISPATCHER,
  'inspector.html': ROLE.INSPECTOR,
  'new-request.html': ROLE.DISPATCHER,
}

const staffDir = path.join(config.publicDir, 'staff')
const sameCase = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p)

/** Відносний шлях усередині public/staff/, якщо адреса веде туди; інакше null. */
function staffTarget(urlPath: string): string | null | 'bad' {
  let decoded: string
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return 'bad'
  }
  if (decoded.includes('\0')) return 'bad'
  const file = path.resolve(config.publicDir, `.${path.sep}${decoded}`)
  const relative = path.relative(sameCase(staffDir), sameCase(file))
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null
  return relative
}

const guard: RequestHandler = (req, res, next) => {
  const target = staffTarget(req.path)
  if (target === null) return next()
  if (target === 'bad') {
    res.status(400).send('Неправильна адреса')
    return
  }

  const page = target.toLowerCase().replaceAll('\\', '/')
  const role = PAGE_ROLE[page]
  if (!role) {
    res.status(404).send('Сторінку не знайдено')
    return
  }
  loadUser(req, res, () => {
    if (!req.user) {
      res.redirect(302, '/login.html')
      return
    }
    if (req.user.role !== role) {
      res.status(403).send('Немає доступу до цієї сторінки')
      return
    }
    res.set('Cache-Control', 'no-store')
    res.sendFile(path.join(staffDir, page))
  })
}

// Підключається перед загальною роздачею public/, щоб та ніколи не віддала ці файли сама
export const serveStaffPages = (app: express.Express) => app.use(guard)
