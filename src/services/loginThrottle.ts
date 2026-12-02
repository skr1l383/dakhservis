// Обмеження невдалих спроб входу (Р-10, AC-12.7). Лічимо для пари «адреса пристрою + логін»:
// так пароль не перебрати, а зловмисник з іншої адреси не заблокує вхід диспетчеру з офісу.
// Лічильник у памʼяті сервера: після перезапуску починається спочатку - для одного сервера досить.
import { AppError } from '../utils/AppError.ts'
import { now } from '../utils/clock.ts'

export const MAX_FAILED_LOGINS = 10
export const LOCK_MINUTES = 15
const WINDOW_MS = LOCK_MINUTES * 60_000
const MAX_TRACKED = 10_000

interface Attempts {
  failures: number
  firstFailureAt: number
  lockedUntil: number
}

let attempts = new Map<string, Attempts>()

/** Новий застосунок (і кожен тест) починає з чистого лічильника. */
export function resetLoginThrottle(): void {
  attempts = new Map()
}

export const throttleKey = (clientAddress: string, login: string) => `${clientAddress}|${login.toLowerCase()}`

/** Кидає 429, поки вхід заблоковано; правильний пароль під час блокування теж не пускає. */
export function assertLoginAllowed(key: string): void {
  const entry = attempts.get(key)
  if (!entry) return
  const current = now().getTime()
  if (entry.lockedUntil > current) {
    throw AppError.tooManyAttempts(
      `Забагато невдалих спроб входу, спробуйте через ${LOCK_MINUTES} хвилин`,
      Math.ceil((entry.lockedUntil - current) / 1000),
    )
  }
  if (entry.lockedUntil) attempts.delete(key)
}

export function recordFailedLogin(key: string): void {
  const current = now().getTime()
  let entry = attempts.get(key)
  // Невдалі спроби, давніші за 15 хвилин, не рахуються: «10 поспіль» - за короткий час
  if (!entry || current - entry.firstFailureAt > WINDOW_MS) {
    entry = { failures: 0, firstFailureAt: current, lockedUntil: 0 }
  }
  entry.failures += 1
  if (entry.failures >= MAX_FAILED_LOGINS) entry.lockedUntil = current + WINDOW_MS
  attempts.set(key, entry)
  if (attempts.size > MAX_TRACKED) prune(current)
}

export function recordSuccessfulLogin(key: string): void {
  attempts.delete(key)
}

/** Прибирає застарілі записи, щоб перебір тисяч логінів не роздував памʼять сервера. */
function prune(current: number): void {
  for (const [key, entry] of attempts) {
    if (entry.lockedUntil <= current && current - entry.firstFailureAt > WINDOW_MS) attempts.delete(key)
  }
}
