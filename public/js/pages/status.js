// T-05: статус заявки за номером і телефоном (AC-2.1 – AC-2.6). Текст статусу приходить
// з сервера готовим (statusText), сторінка лише красиво його показує.
import { api, clearFieldErrors, showFieldErrors } from '../api.js'
import { formatInstant, formatYmd, roofText } from '../labels.js'

const form = document.getElementById('status-form')
const lookupView = document.getElementById('lookup-view')
const resultView = document.getElementById('result-view')
const formError = document.getElementById('form-error')
const submitBtn = document.getElementById('submit-btn')
const $ = (id) => document.getElementById(id)

const PILL = {
  new: { text: 'Прийнята', className: 'pill-new' },
  assigned: { text: 'Огляд призначено', className: 'pill-assigned' },
  inspected: { text: 'Огляд проведено', className: 'pill-inspected' },
  cancelled: { text: 'Скасована', className: 'pill-cancelled' },
}

// Великим текстом - лише те, що додає до позначки: для призначеної заявки це дата огляду.
// Для проведеного огляду і скасування пояснення є у власних плашках нижче.
const HINT = {
  new: 'Диспетчер призначить інспектора і дату огляду. Перевірте статус пізніше.',
}
const STEPS = ['new', 'assigned', 'inspected']

function setBusy(busy) {
  submitBtn.disabled = busy
  submitBtn.setAttribute('aria-busy', String(busy))
  submitBtn.textContent = busy ? 'Шукаємо…' : 'Показати статус'
}

function show(element, visible) {
  element.hidden = !visible
}

function renderResult(data) {
  $('r-number').textContent = `№ ${data.number}`

  const pill = PILL[data.status]
  $('r-pill').className = `status-pill ${pill.className}`
  // Позначка показує коротку назву, а для «Призначена» текст статусу зі спеки з датою
  // («Призначено огляд на 05.12.2026») стоїть окремо великим рядком
  $('r-pill').textContent = data.status === 'assigned' ? pill.text : data.statusText
  $('r-status-text').textContent = data.statusText
  show($('r-status-text'), data.status === 'assigned')
  $('r-status-hint').textContent = HINT[data.status] ?? ''
  show($('r-status-hint'), Boolean(HINT[data.status]))

  // Етапи: пройдені, поточний і майбутні; для скасованої заявки етапи не показуємо
  const progress = $('r-progress')
  show(progress, data.status !== 'cancelled')
  const current = STEPS.indexOf(data.status)
  for (const item of progress.children) {
    const index = STEPS.indexOf(item.dataset.step)
    item.className = index < current ? 'done' : index === current ? 'current' : ''
    if (index === current) item.setAttribute('aria-current', 'step')
    else item.removeAttribute('aria-current')
  }

  const result = data.result
  show($('r-verdict'), Boolean(result))
  if (result) {
    $('r-verdict').className = `verdict ${result.needsRepair ? 'verdict-repair' : 'verdict-ok'}`
    $('r-verdict-title').textContent = result.needsRepair ? 'Потрібен ремонт' : 'Ремонт не потрібен'
    $('r-verdict-comment').textContent = result.comment ?? ''
    show($('r-verdict-comment'), Boolean(result.comment))
    show($('r-verdict-next'), result.needsRepair)
  }

  show($('r-cancel'), data.status === 'cancelled')
  $('r-cancel-reason').textContent = data.cancelReason ? `Причина: ${data.cancelReason}` : ''
  show($('r-cancel-reason'), Boolean(data.cancelReason))

  $('r-address').textContent = data.address
  $('r-roof').textContent = roofText(data.roofType, data.roofTypeOther)
  $('r-desired').textContent = formatYmd(data.desiredDate)
  $('r-created').textContent = formatInstant(data.createdAt)

  lookupView.hidden = true
  resultView.hidden = false
  window.scrollTo(0, 0)
  resultView.focus()
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  clearFieldErrors(form)
  formError.hidden = true
  setBusy(true)
  try {
    const data = await api('POST', '/api/requests/status', {
      number: form.number.value,
      phone: form.phone.value,
    })
    renderResult(data)
  } catch (error) {
    const text = error.status === 404 ? 'Заявку не знайдено. Перевірте номер і телефон, вказаний у заявці.' : showFieldErrors(form, error)
    if (text) {
      formError.textContent = text
      formError.hidden = false
    }
  } finally {
    setBusy(false)
  }
})

$('again-btn').addEventListener('click', () => {
  form.reset()
  resultView.hidden = true
  lookupView.hidden = false
  form.number.focus()
})

// Зі сторінки «Заявку прийнято» приходимо з ?number=17; телефон в адресу не кладемо навмисно
const prefill = new URLSearchParams(location.search).get('number')
if (prefill && /^\d{1,9}$/.test(prefill)) {
  form.number.value = prefill
  form.phone.focus()
}
