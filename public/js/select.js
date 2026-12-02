// T-18: гарний випадаючий список замість системного. Розкритий системний <select> малює
// операційна система, і його не оформити, тому список малюємо самі.
//
// Сам <select> лишається на сторінці (прихований): саме він тримає значення, потрапляє у
// форму і отримує помилки від сервера. Компонент лише показує його гарно і пише вибір назад
// у select з подією change - тож код форм і тести працюють так само, як зі звичайним списком.
//
// Клавіатура як у звичайного списку: ↓ ↑ Home End - пересунутись, Enter чи пробіл - вибрати,
// Esc - закрити, перша літера - перейти до пункту на неї. Для читачів екрана - роль listbox.

let uid = 0

export function enhanceSelect(select) {
  const id = select.id || `dd-${++uid}`
  select.id = id

  const wrap = document.createElement('div')
  wrap.className = 'dd'
  select.parentNode.insertBefore(wrap, select)

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'dd-button'
  button.id = `${id}-button`
  button.setAttribute('aria-haspopup', 'listbox')
  button.setAttribute('aria-expanded', 'false')
  const valueText = document.createElement('span')
  valueText.className = 'dd-value'
  button.append(valueText)

  const list = document.createElement('ul')
  list.className = 'dd-list'
  list.id = `${id}-list`
  list.setAttribute('role', 'listbox')
  list.hidden = true
  button.setAttribute('aria-controls', list.id)

  select.classList.add('dd-native')
  select.tabIndex = -1
  select.setAttribute('aria-hidden', 'true')
  wrap.append(button, list, select)

  // Підпис поля тепер підписує кнопку: клік по ньому відкриває список, читач екрана його називає
  const root = select.closest('form') ?? document
  const label = root.querySelector(`label[for="${id}"]`)
  if (label) {
    label.htmlFor = button.id
    label.id ||= `${id}-label`
    button.setAttribute('aria-labelledby', `${label.id} ${button.id}`)
    list.setAttribute('aria-labelledby', label.id)
  }

  // Порожній пункт («Оберіть інспектора») - це підказка в кнопці, а не варіант у списку.
  // У фільтрах (data-allow-empty) порожній пункт - це «Усі …», і його можна вибрати.
  const allowEmpty = 'allowEmpty' in select.dataset
  const options = () => [...select.options].filter((o) => (allowEmpty || o.value !== '') && !o.disabled)
  const placeholder = () => [...select.options].find((o) => o.value === '')?.textContent ?? 'Оберіть'
  let active = -1

  function render() {
    const opts = options()
    const selected = opts.find((o) => o.value === select.value)
    valueText.textContent = selected ? selected.textContent : placeholder()
    button.classList.toggle('dd-placeholder', !selected)
    // Фільтр, що щось відсіює, підсвічуємо: видно, що список зараз не повний
    button.classList.toggle('dd-filtered', allowEmpty && select.value !== '')

    list.replaceChildren(
      ...opts.map((opt, index) => {
        const item = document.createElement('li')
        item.id = `${id}-opt-${index}`
        item.setAttribute('role', 'option')
        item.setAttribute('aria-selected', String(opt.value === select.value))
        item.textContent = opt.textContent
        item.addEventListener('pointerdown', (e) => e.preventDefault()) // фокус лишається на кнопці
        item.addEventListener('click', () => choose(index))
        item.addEventListener('pointermove', () => setActive(index))
        return item
      }),
    )
  }

  function setActive(index) {
    const items = [...list.children]
    if (!items.length) return
    active = Math.max(0, Math.min(index, items.length - 1))
    items.forEach((item, i) => item.classList.toggle('dd-active', i === active))
    button.setAttribute('aria-activedescendant', items[active].id)
    items[active].scrollIntoView({ block: 'nearest' })
  }

  function open() {
    if (button.disabled || !list.hidden) return
    render()
    list.hidden = false
    wrap.classList.add('dd-open')
    button.setAttribute('aria-expanded', 'true')
    const selectedIndex = options().findIndex((o) => o.value === select.value)
    setActive(selectedIndex >= 0 ? selectedIndex : 0)
  }

  function close() {
    if (list.hidden) return
    list.hidden = true
    wrap.classList.remove('dd-open')
    button.setAttribute('aria-expanded', 'false')
    button.removeAttribute('aria-activedescendant')
  }

  function choose(index) {
    const opt = options()[index]
    if (!opt) return
    if (select.value !== opt.value) {
      select.value = opt.value
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    // Вибір прибирає червону рамку: людина вже виправляє поле
    select.removeAttribute('aria-invalid')
    render()
    close()
    button.focus()
  }

  button.addEventListener('click', () => (list.hidden ? open() : close()))

  button.addEventListener('keydown', (e) => {
    const isOpen = !list.hidden
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (isOpen) setActive(active + 1)
        else open()
        break
      case 'ArrowUp':
        e.preventDefault()
        if (isOpen) setActive(active - 1)
        else open()
        break
      case 'Home':
        if (isOpen) {
          e.preventDefault()
          setActive(0)
        }
        break
      case 'End':
        if (isOpen) {
          e.preventDefault()
          setActive(list.children.length - 1)
        }
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (isOpen) choose(active)
        else open()
        break
      case 'Escape':
        if (isOpen) {
          e.preventDefault()
          close()
        }
        break
      case 'Tab':
        close()
        break
      default:
        // Перша літера - до наступного пункту, що з неї починається
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const letter = e.key.toLowerCase()
          const opts = options()
          const start = isOpen ? active + 1 : opts.findIndex((o) => o.value === select.value) + 1
          for (let step = 0; step < opts.length; step++) {
            const index = (start + step) % opts.length
            if (opts[index].textContent.trim().toLowerCase().startsWith(letter)) {
              if (isOpen) setActive(index)
              else choose(index)
              break
            }
          }
        }
    }
  })

  // Клік повз список - закрити
  document.addEventListener('pointerdown', (e) => {
    if (!wrap.contains(e.target)) close()
  })

  // Помилка від сервера ставиться на select (showFieldErrors) - показуємо її на кнопці;
  // а коли showFieldErrors переводить фокус на поле з помилкою, приймає його кнопка
  new MutationObserver(() => {
    const invalid = select.getAttribute('aria-invalid')
    if (invalid) button.setAttribute('aria-invalid', invalid)
    else button.removeAttribute('aria-invalid')
    button.disabled = select.disabled
  }).observe(select, { attributes: true, attributeFilter: ['aria-invalid', 'disabled'] })
  select.addEventListener('focus', () => button.focus())

  // Скидання форми змінює select без події - оновлюємо вигляд після нього
  select.form?.addEventListener('reset', () => setTimeout(render))

  render()
  return { refresh: render }
}
