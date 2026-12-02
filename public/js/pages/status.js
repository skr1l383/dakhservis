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
  // Диспетчер завжди вказує причину (AC-7.2), тож скасування без причини - це скасування клієнтом
  const hint =
    data.status === 'cancelled' && !data.cancelReason
      ? 'Ви скасували цю заявку. Якщо огляд знову знадобиться, подайте нову заявку.'
      : HINT[data.status]
  $('r-status-hint').textContent = hint ?? ''
  show($('r-status-hint'), Boolean(hint))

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

  show($('r-cancel'), data.status === 'cancelled' && Boolean(data.cancelReason))
  $('r-cancel-reason').textContent = data.cancelReason ? `Причина: ${data.cancelReason}` : ''

  $('r-address').textContent = data.address
  $('r-roof').textContent = roofText(data.roofType, data.roofTypeOther)
  $('r-desired').textContent = formatYmd(data.desiredDate)
  $('r-created').textContent = formatInstant(data.createdAt)

  // Скасувати можна лише до огляду (AC-3.1, AC-3.2); сервер однаково перевіряє це сам
  show($('cancel-area'), data.canCancel)
  closeConfirm()
  $('confirm-number').textContent = `№ ${data.number}`

  lookupView.hidden = true
  resultView.hidden = false
  window.scrollTo(0, 0)
  resultView.focus()
}

// Номер і телефон останнього успішного пошуку: потрібні, щоб скасувати саме цю заявку.
// Живуть лише в пам'яті сторінки, нікуди не зберігаються.
let lastLookup = null

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  clearFieldErrors(form)
  formError.hidden = true
  setBusy(true)
  try {
    const lookup = { number: form.number.value, phone: form.phone.value }
    const data = await api('POST', '/api/requests/status', lookup)
    lastLookup = lookup
    show($('r-notice'), false)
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

// ---------- Скасування (T-06) ----------

function openConfirm() {
  show($('cancel-btn'), false)
  show($('cancel-confirm'), true)
  $('cancel-no').focus()
}

function closeConfirm() {
  show($('cancel-confirm'), false)
  show($('cancel-btn'), true)
  show($('cancel-error'), false)
}

$('cancel-btn').addEventListener('click', openConfirm)
$('cancel-no').addEventListener('click', () => {
  closeConfirm()
  $('cancel-btn').focus()
})

$('cancel-yes').addEventListener('click', async () => {
  const yes = $('cancel-yes')
  yes.disabled = true
  yes.setAttribute('aria-busy', 'true')
  try {
    const data = await api('POST', '/api/requests/cancel', lastLookup)
    renderResult(data)
    // Щойно скасовано: зеленого повідомлення досить, та сама підказка в картці була б повтором
    show($('r-notice'), true)
    show($('r-status-hint'), false)
  } catch (error) {
    // Напр., диспетчер щойно призначив чи інспектор провів огляд: показуємо причину і свіжий статус
    $('cancel-error').textContent = error.message
    show($('cancel-error'), true)
    if (error.status === 409) {
      const fresh = await api('POST', '/api/requests/status', lastLookup).catch(() => null)
      if (fresh && !fresh.canCancel) {
        renderResult(fresh)
        formError.hidden = true
        show($('r-notice'), false)
        $('r-status-hint').textContent = error.message
        show($('r-status-hint'), true)
      }
    }
  } finally {
    yes.disabled = false
    yes.removeAttribute('aria-busy')
  }
})

$('again-btn').addEventListener('click', () => {
  lastLookup = null
  show($('r-notice'), false)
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
