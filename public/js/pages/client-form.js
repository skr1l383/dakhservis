// T-04: форма заявки клієнта (AC-1.1 – AC-1.12). Сервер перевіряє все сам (T-03);
// перевірки тут лише для зручності: межі дати в календарі, миттєва підказка про вихідний
// і про фото, щоб не чекати завантаження файлів, які однаково буде відхилено.
import { apiForm, clearFieldErrors, showFieldErrors } from '../api.js'

const MAX_PHOTO_BYTES = 10 * 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png']

const form = document.getElementById('request-form')
// Та сама форма і для клієнта (/api/requests), і для диспетчера за дзвінком (T-07):
// сторінка диспетчера вказує свою адресу в data-endpoint
const endpoint = form.dataset.endpoint ?? '/api/requests'
const formView = document.getElementById('form-view')
const successView = document.getElementById('success-view')
const formError = document.getElementById('form-error')
const submitBtn = document.getElementById('submit-btn')
const submitLabel = submitBtn.textContent // «Надіслати заявку» у клієнта, «Зберегти заявку» в диспетчера
const roofOtherBlock = document.getElementById('roof-other-block')
const roofTiles = document.getElementById('roof-tiles')
const photosInput = form.elements.namedItem('photos')
const dropzone = document.getElementById('dropzone')
const dropzoneTitle = document.getElementById('dropzone-title')
const thumbs = document.getElementById('thumbs')
const photoCount = document.getElementById('photo-count')
const copyBtn = document.getElementById('copy-number-btn')
const maxPhotos = Number(photosInput.dataset.maxPhotos)

function showFieldError(field, message) {
  const holder = form.querySelector(`[data-error-for="${field}"]`)
  const input = form.elements.namedItem(field)
  holder.textContent = message
  holder.hidden = !message
  if (input && 'setAttribute' in input) {
    if (message) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
  }
  markGroup(field, Boolean(message))
}

// Тип даху і фото - це групи, а не одне поле, тож червону рамку малюємо на всій групі
const GROUPS = { roofType: () => roofTiles, photos: () => dropzone }

function markGroup(field, invalid) {
  const group = GROUPS[field]?.()
  if (!group) return
  if (invalid) group.setAttribute('aria-invalid', 'true')
  else group.removeAttribute('aria-invalid')
}

// ---------- Дата: «сьогодні» за Києвом, як рахує сервер ----------

function todayKyiv() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date())
}

function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

function isWeekend(ymd) {
  const day = new Date(`${ymd}T12:00:00Z`).getUTCDay()
  return day === 0 || day === 6
}

function setDateLimits() {
  const today = todayKyiv()
  form.desiredDate.min = addDays(today, 1)
  form.desiredDate.max = addDays(today, 30)
}

// Найближчі робочі дні - кнопками: більшість людей обирає щось на цьому тижні чи наступному,
// і так вихідний обрати просто неможливо. Для решти днів лишається звичайний календар.
const QUICK_DAYS = 8
const dateQuick = document.getElementById('date-quick')
const weekdayFmt = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', timeZone: 'UTC' })
const dayMonthFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function nextWorkdays(count) {
  const today = todayKyiv()
  const days = []
  for (let offset = 1; offset <= 30 && days.length < count; offset++) {
    const ymd = addDays(today, offset)
    if (!isWeekend(ymd)) days.push(ymd)
  }
  return days
}

function renderQuickDates() {
  dateQuick.replaceChildren(
    ...nextWorkdays(QUICK_DAYS).map((ymd) => {
      const date = new Date(`${ymd}T12:00:00Z`)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'date-chip'
      button.dataset.date = ymd
      const weekday = document.createElement('span')
      weekday.className = 'wd'
      weekday.textContent = weekdayFmt.format(date)
      const dayMonth = document.createElement('span')
      dayMonth.className = 'dm'
      dayMonth.textContent = dayMonthFmt.format(date).replace('.', '')
      button.append(weekday, dayMonth)
      return button
    }),
  )
  syncQuickDates()
}

function syncQuickDates() {
  for (const chip of dateQuick.querySelectorAll('.date-chip')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.date === form.desiredDate.value))
  }
}

dateQuick.addEventListener('click', (event) => {
  const chip = event.target.closest('.date-chip')
  if (!chip) return
  form.desiredDate.value = chip.dataset.date
  form.desiredDate.dispatchEvent(new Event('change', { bubbles: true }))
})

// Календар відкривається натиском будь-де на полі, а не лише на маленьку іконку
form.desiredDate.addEventListener('click', () => {
  try {
    form.desiredDate.showPicker()
  } catch {
    // Старі браузери без showPicker відкривають календар по іконці, як і раніше
  }
})

// Календар телефона не вміє ховати вихідні, тому кажемо одразу, а не після надсилання
form.desiredDate.addEventListener('change', () => {
  const value = form.desiredDate.value
  showFieldError('desiredDate', value && isWeekend(value) ? 'Можна обрати лише робочий день (пн–пт)' : '')
  syncQuickDates()
})

// ---------- Тип даху «інше» ----------

function syncRoofOther() {
  const isOther = form.roofType.value === 'other'
  roofOtherBlock.hidden = !isOther
  form.roofTypeOther.required = isOther
  if (!isOther) showFieldError('roofTypeOther', '')
}

roofTiles.addEventListener('change', () => {
  showFieldError('roofType', '')
  syncRoofOther()
  if (form.roofType.value === 'other') form.roofTypeOther.focus()
})

// ---------- Фото ----------
// Вибрані фото зберігаємо самі: так можна додавати їх кількома заходами (на телефоні зручніше
// по одному), прибирати зайве і перетягувати файли. Перед надсиланням список кладеться назад у
// поле photos, тож форма надсилає його як звичайне поле з файлами.

let selected = [] // { file, url }

const fileKey = (file) => `${file.name}|${file.size}|${file.lastModified}`

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}

function syncInputFiles() {
  const transfer = new DataTransfer()
  for (const { file } of selected) transfer.items.add(file)
  photosInput.files = transfer.files
}

function addFiles(files) {
  const problems = []
  for (const file of files) {
    if (selected.some((s) => fileKey(s.file) === fileKey(file))) continue
    if (!PHOTO_TYPES.includes(file.type)) {
      problems.push(`Файл «${file.name}» не є фото JPEG чи PNG`)
    } else if (file.size > MAX_PHOTO_BYTES) {
      problems.push(`Фото «${file.name}» більше 10 МБ`)
    } else if (selected.length >= maxPhotos) {
      problems.push(`Можна додати не більше ${maxPhotos} фото`)
      break
    } else {
      selected.push({ file, url: URL.createObjectURL(file) })
    }
  }
  syncInputFiles()
  renderThumbs()
  showFieldError('photos', problems[0] ?? '')
}

function removeFile(index) {
  URL.revokeObjectURL(selected[index].url)
  selected.splice(index, 1)
  syncInputFiles()
  renderThumbs()
  showFieldError('photos', '')
}

function clearFiles() {
  for (const { url } of selected) URL.revokeObjectURL(url)
  selected = []
  syncInputFiles()
  renderThumbs()
}

function renderThumbs() {
  thumbs.replaceChildren(
    ...selected.map(({ file, url }, index) => {
      const item = document.createElement('li')
      item.className = 'thumb'

      const img = document.createElement('img')
      img.src = url
      img.alt = file.name

      const size = document.createElement('span')
      size.className = 'thumb-size'
      size.textContent = formatSize(file.size)

      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'thumb-remove'
      remove.setAttribute('aria-label', `Прибрати фото ${file.name}`)
      remove.addEventListener('click', () => removeFile(index))

      item.append(img, size, remove)
      return item
    }),
  )
  thumbs.hidden = selected.length === 0
  photoCount.hidden = selected.length === 0
  photoCount.textContent = `${selected.length} з ${maxPhotos} фото`

  const full = selected.length >= maxPhotos
  dropzone.dataset.full = String(full)
  photosInput.disabled = full
  dropzoneTitle.textContent = full ? 'Додано максимум фото' : selected.length ? 'Додати ще фото' : 'Додайте фото даху'
}

photosInput.addEventListener('change', () => {
  // Поле показує лише щойно вибрані файли: додаємо їх до вже вибраних
  const picked = [...photosInput.files].filter((f) => !selected.some((s) => s.file === f))
  addFiles(picked)
})

for (const type of ['dragenter', 'dragover']) {
  dropzone.addEventListener(type, (event) => {
    event.preventDefault()
    if (!photosInput.disabled) dropzone.classList.add('dragover')
  })
}
for (const type of ['dragleave', 'drop']) {
  dropzone.addEventListener(type, () => dropzone.classList.remove('dragover'))
}
dropzone.addEventListener('drop', (event) => {
  event.preventDefault()
  if (!photosInput.disabled) addFiles([...event.dataTransfer.files])
})

// ---------- Надсилання ----------

function setBusy(busy) {
  submitBtn.disabled = busy
  submitBtn.setAttribute('aria-busy', String(busy))
  submitBtn.textContent = busy ? 'Надсилаємо…' : submitLabel
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  clearFieldErrors(form)
  for (const field of Object.keys(GROUPS)) markGroup(field, false)
  formError.hidden = true

  // Вимкнене поле (коли додано максимум фото) FormData пропускає, тож вмикаємо на час збирання
  photosInput.disabled = false
  const data = new FormData(form)
  photosInput.disabled = selected.length >= maxPhotos
  // Уточнення потрібне лише для «інше»; приховане поле не надсилаємо
  if (form.roofType.value !== 'other') data.delete('roofTypeOther')

  setBusy(true)
  try {
    const result = await apiForm('POST', endpoint, data)
    showSuccess(result.number)
  } catch (error) {
    const text = showFieldErrors(form, error)
    for (const { field } of error.details ?? []) markGroup(field, true)
    // showFieldErrors фокусує перше поле з помилкою; групу без поля прокручуємо самі
    const firstError = form.querySelector('.field-error:not([hidden])')
    if (firstError && !form.querySelector('[aria-invalid="true"]:focus')) {
      firstError.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    if (text) {
      formError.textContent = text
      formError.hidden = false
      formError.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  } finally {
    setBusy(false)
  }
})

// ---------- Заявку прийнято ----------

let lastNumber = null

function showSuccess(number) {
  lastNumber = number
  document.getElementById('request-number').textContent = `№ ${number}`
  // Номер переносимо на сторінку статусу, телефон - ні: йому не місце в адресі сторінки
  const statusLink = document.getElementById('status-link')
  if (statusLink) statusLink.href = `/status.html?number=${encodeURIComponent(number)}`
  // Буфер обміну працює лише на https і localhost; на інших адресах кнопку не показуємо
  copyBtn.hidden = !navigator.clipboard
  copyBtn.textContent = 'Скопіювати номер'
  formView.hidden = true
  successView.hidden = false
  window.scrollTo(0, 0)
  successView.focus()
}

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(String(lastNumber))
    copyBtn.textContent = 'Скопійовано ✓'
  } catch {
    copyBtn.textContent = 'Не вдалося скопіювати'
  }
})

document.getElementById('new-request-btn').addEventListener('click', () => {
  form.reset()
  clearFieldErrors(form)
  clearFiles()
  for (const field of Object.keys(GROUPS)) markGroup(field, false)
  syncRoofOther()
  setDateLimits()
  renderQuickDates()
  successView.hidden = true
  formView.hidden = false
  form.clientName.focus()
})

setDateLimits()
renderQuickDates()
syncRoofOther()
renderThumbs()
