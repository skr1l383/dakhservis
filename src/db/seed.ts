// Акаунти працівників заводяться наперед (відповідь замовника 28): керування акаунтами в
// інтерфейсі немає. Запуск: npm run seed. Повторний запуск нічого не дублює.
import { pathToFileURL } from 'node:url'
import { config } from '../config.ts'
import { ROLE, type Role } from '../constants.ts'
import { hashPassword } from '../utils/password.ts'
import { getDb, initDb } from './connect.ts'

// Пароль для демо; на справжньому сервері задається змінною SEED_PASSWORD
export const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'dakh2026'

export const SEED_USERS: { login: string; role: Role; name: string }[] = [
  { login: 'dispatcher', role: ROLE.DISPATCHER, name: 'Диспетчер' },
  { login: 'inspector1', role: ROLE.INSPECTOR, name: 'Інспектор 1' },
  { login: 'inspector2', role: ROLE.INSPECTOR, name: 'Інспектор 2' },
  { login: 'inspector3', role: ROLE.INSPECTOR, name: 'Інспектор 3' },
]

export async function seedUsers(): Promise<void> {
  const insert = getDb().prepare(
    'INSERT OR IGNORE INTO users (login, password_hash, role, name) VALUES (?, ?, ?, ?)',
  )
  for (const user of SEED_USERS) {
    insert.run(user.login, await hashPassword(SEED_PASSWORD), user.role, user.name)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  initDb(config.dbFile)
  await seedUsers()
  console.log(`Акаунти готові: ${SEED_USERS.map((u) => u.login).join(', ')}`)
}
