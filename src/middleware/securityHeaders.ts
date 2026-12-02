// Захисні заголовки на кожну відповідь (T-19, plan.md «Безпека»). Без сторонніх бібліотек:
// заголовків небагато, і так видно, що саме дозволено.
import type { RequestHandler } from 'express'

const CSP = [
  "default-src 'self'",
  "script-src 'self'", // жодних вбудованих скриптів: навіть якщо хтось вставить <script>, він не виконається
  "style-src 'self'",
  "img-src 'self' data: blob:", // data: - іконки в CSS, blob: - мініатюри вибраних фото
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'", // сторінку не можна вбудувати в чужий сайт і змусити натиснути кнопку
].join('; ')

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  })
  next()
}

/** Відповіді API містять персональні дані: браузер і проксі не повинні їх зберігати. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
}
