// Увесь сервер бере «зараз» звідси, щоб тести могли поставити будь-яку дату
// (правила «від завтра», «пн–пт», «12 годин сесії» інакше залежали б від дня запуску).
let current: () => Date = () => new Date()

export const now = (): Date => current()

export function setClock(fn: () => Date): void {
  current = fn
}

export function resetClock(): void {
  current = () => new Date()
}
