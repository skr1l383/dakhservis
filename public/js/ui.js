// Спільні дрібниці вигляду для сторінок працівників (T-18): «скелетони» під час
// завантаження і порожній стан списку.

/** Сірі заготовки карток, поки список вантажиться: сторінка не стрибає, коли дані приходять. */
export function skeletonCards(count = 3) {
  return Array.from({ length: count }, () => {
    const card = document.createElement('div')
    card.className = 'card skeleton'
    card.setAttribute('aria-hidden', 'true')
    card.innerHTML = '<span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span>'
    return card
  })
}

/** Порожній список: заголовок і підказка, що робити далі. */
export function emptyState(title, text = '') {
  const box = document.createElement('div')
  box.className = 'empty-state'
  const icon = document.createElement('span')
  icon.className = 'empty-icon'
  icon.setAttribute('aria-hidden', 'true')
  const heading = document.createElement('p')
  heading.className = 'empty-title'
  heading.textContent = title
  box.append(icon, heading)
  if (text) {
    const hint = document.createElement('p')
    hint.className = 'empty-text'
    hint.textContent = text
    box.append(hint)
  }
  return box
}
