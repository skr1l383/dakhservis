// Спільне для сторінок працівників: ім'я в шапці і кнопка «Вийти» (AC-12.6).
// Сервер і так не віддасть сторінку без входу; перевірка тут потрібна, коли сесія
// закінчилась, поки сторінка була відкрита.
import { api } from './api.js'

export async function initStaffPage() {
  let user
  try {
    user = await api('GET', '/api/auth/me')
  } catch {
    location.href = '/login.html'
    return null
  }
  document.getElementById('who').textContent = user.name
  document.getElementById('logout').addEventListener('click', async () => {
    await api('POST', '/api/auth/logout').catch(() => {})
    location.href = '/login.html'
  })
  return user
}
