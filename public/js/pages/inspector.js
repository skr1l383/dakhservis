import { api, apiForm, clearFieldErrors, showFieldErrors } from '../api.js'
import { createPhotoPicker } from '../photo-picker.js'
import { initStaffPage } from '../staff.js'
import { emptyState, skeletonCards } from '../ui.js'

const STATUS_LABEL = {
  assigned: 'Очікує огляду',
  inspected: 'Огляд проведено',
}

const ROOF_LABEL = {
  metal_tile: 'Металочерепиця',
  profiled_sheet: 'Профнастил',
  bitumen_tile: 'Бітумна черепиця',
  slate: 'Шифер',
  flat_soft: 'Плоска мʼяка покрівля',
  other: 'Інше',
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function formatDate(ymd) {
  if (!ymd) return ''
  const parts = ymd.split('-')
  if (parts.length !== 3) return ymd
  return `${parts[2]}.${parts[1]}.${parts[0]}`
}

function formatDateTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatRoof(item) {
  const base = ROOF_LABEL[item.roofType] ?? item.roofType
  return item.roofType === 'other' && item.roofTypeOther ? `${base} (${item.roofTypeOther})` : base
}

function makePhoneLink(phone) {
  const link = el('a', '', phone)
  link.href = `tel:${phone}`
  return link
}

// Велика кнопка дзвінка: інспектор на обʼєкті часто телефонує клієнту (T-18)
function makeCallButton(phone) {
  const link = el('a', 'button call-button', 'Подзвонити')
  link.href = `tel:${phone}`
  link.setAttribute('aria-label', `Подзвонити клієнту ${phone}`)
  return link
}

function makeBadges(item) {
  const wrap = el('div', 'badges')
  if (item.isUrgent) wrap.append(el('span', 'badge badge-urgent', 'Термінова'))
  wrap.append(el('span', `badge badge-${item.status}`, STATUS_LABEL[item.status] ?? item.status))
  return wrap
}

function makePhotoGrid(photos, altText) {
  const grid = el('div', 'photo-grid')
  for (const photo of photos) {
    const link = document.createElement('a')
    link.href = photo.url
    link.target = '_blank'
    link.rel = 'noopener'
    const img = document.createElement('img')
    img.src = photo.url
    img.alt = altText
    img.loading = 'lazy'
    link.append(img)
    grid.append(link)
  }
  return grid
}

function addDetailRow(grid, label, value) {
  const dt = el('dt', '', label)
  const dd = el('dd')
  if (value instanceof Node) dd.append(value)
  else dd.textContent = value
  grid.append(dt, dd)
}

function renderInspectionCard(item, onOpen) {
  // Проведений огляд приглушений: на день лишаються помітними ті, що ще попереду
  const done = item.status === 'inspected'
  const card = el('article', `card request-item${item.isUrgent && !done ? ' urgent' : ''}${done ? ' closed' : ''}`)
  card.tabIndex = 0
  card.setAttribute('role', 'button')

  const head = el('div', 'row-head')
  head.append(el('strong', '', `Заявка №${item.id}`))
  head.append(makeBadges(item))
  card.append(head)

  const clientLine = el('p')
  clientLine.append(`${item.clientName} · `)
  clientLine.append(makePhoneLink(item.phone))
  card.append(clientLine)

  card.append(el('p', 'card-address', item.address))
  card.append(el('p', 'muted', formatRoof(item)))
  card.append(el('p', 'clamp-2', item.description))

  if (item.requestPhotos.length) {
    card.append(makePhotoGrid(item.requestPhotos, `Фото заявки №${item.id}`))
  }

  const actions = el('div', 'card-actions')
  const openBtn = el('button', done ? 'secondary' : '', done ? 'Переглянути результат' : 'Відкрити огляд')
  openBtn.type = 'button'
  actions.append(makeCallButton(item.phone), openBtn)
  card.append(actions)

  card.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a')) return
    onOpen(item.id)
  })
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(item.id)
    }
  })
  return card
}

function renderResultForm(item, onUpdated) {
  const card = el('section', 'card')
  card.append(el('h2', '', 'Результат огляду'))

  const form = document.createElement('form')
  form.noValidate = true

  // Висновок - дві великі картки, зручні для пальця на обʼєкті (T-18)
  const verdict = el('fieldset', 'roof-types')
  verdict.append(el('legend', '', 'Висновок'))
  const tiles = el('div', 'tiles tiles-2')
  for (const [value, title, sub] of [
    ['false', 'Ремонт не потрібен', 'Коментар за бажанням'],
    ['true', 'Потрібен ремонт', 'Коментар обовʼязковий'],
  ]) {
    const tile = el('label', 'tile')
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'needsRepair'
    radio.value = value
    tile.append(radio, el('span', 'tile-title', title), el('span', 'tile-sub', sub))
    tiles.append(tile)
  }
  const repairErr = el('p', 'field-error')
  repairErr.dataset.errorFor = 'needsRepair'
  repairErr.hidden = true
  verdict.append(tiles, repairErr)

  const commentLabel = el('label', '', 'Коментар')
  commentLabel.htmlFor = 'result-comment'
  const commentInput = document.createElement('textarea')
  commentInput.id = 'result-comment'
  commentInput.name = 'comment'
  commentInput.placeholder = 'Що знайшли, що треба зробити'
  const commentErr = el('p', 'field-error')
  commentErr.dataset.errorFor = 'comment'
  commentErr.hidden = true

  const photosLabel = el('p', 'field-title', 'Фото огляду')
  const photosErr = el('p', 'field-error')
  photosErr.dataset.errorFor = 'photos'
  photosErr.hidden = true
  const picker = createPhotoPicker({ id: 'result-photos', max: 10, title: 'Додайте фото даху', errorHolder: photosErr })

  const submitBtn = el('button', '', 'Зберегти результат')
  submitBtn.type = 'submit'
  const btnWrap = el('p', 'actions')
  btnWrap.append(submitBtn)

  const formErr = el('p', 'form-error')
  formErr.hidden = true

  form.append(verdict, commentLabel, commentInput, commentErr, photosLabel, picker.element, photosErr, btnWrap, formErr)

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearFieldErrors(form)
    formErr.textContent = ''
    formErr.hidden = true

    const fd = new FormData()
    const selected = form.querySelector('input[name="needsRepair"]:checked')
    if (selected) fd.append('needsRepair', selected.value)
    fd.append('comment', commentInput.value)
    for (const file of picker.files()) {
      fd.append('photos', file)
    }

    submitBtn.disabled = true
    submitBtn.setAttribute('aria-busy', 'true')
    try {
      const updated = await apiForm('POST', `/api/inspector/inspections/${item.id}/result`, fd)
      onUpdated(updated, 'Результат збережено')
    } catch (err) {
      const msg = showFieldErrors(form, err)
      if (msg) {
        formErr.textContent = msg
        formErr.hidden = false
      }
    } finally {
      submitBtn.disabled = false
      submitBtn.removeAttribute('aria-busy')
    }
  })

  card.append(form)
  return card
}

function renderMissedForm(item, onMissed) {
  const card = el('section', 'card missed-card')

  // Форма схована за кнопкою, щоб «не відбувся» не натиснули випадково замість результату
  const openBtn = el('button', 'secondary', 'Огляд не відбувся')
  openBtn.type = 'button'
  const openHint = el('p', 'muted', 'Клієнта немає вдома, немає доступу на дах тощо: заявка повернеться диспетчеру.')

  const form = document.createElement('form')
  form.noValidate = true
  form.hidden = true

  const commentLabel = el('label', '', 'Чому огляд не відбувся')
  commentLabel.htmlFor = 'missed-comment'
  const commentInput = document.createElement('textarea')
  commentInput.id = 'missed-comment'
  commentInput.name = 'comment'
  commentInput.placeholder = 'Наприклад: ворота зачинені, клієнт не відповідає'
  const commentErr = el('p', 'field-error')
  commentErr.dataset.errorFor = 'comment'
  commentErr.hidden = true

  const submitBtn = el('button', 'danger', 'Позначити: огляд не відбувся')
  submitBtn.type = 'submit'
  const cancelBtn = el('button', 'secondary', 'Скасувати')
  cancelBtn.type = 'button'
  const btnWrap = el('p', 'confirm-actions')
  btnWrap.append(submitBtn, cancelBtn)

  const formErr = el('p', 'form-error')
  formErr.hidden = true

  form.append(commentLabel, commentInput, commentErr, btnWrap, formErr)

  openBtn.addEventListener('click', () => {
    openBtn.hidden = true
    openHint.hidden = true
    form.hidden = false
    commentInput.focus()
  })
  cancelBtn.addEventListener('click', () => {
    form.reset()
    clearFieldErrors(form)
    form.hidden = true
    openBtn.hidden = false
    openHint.hidden = false
  })
  card.append(openBtn, openHint)

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearFieldErrors(form)
    formErr.textContent = ''
    formErr.hidden = true

    submitBtn.disabled = true
    try {
      await api('POST', `/api/inspector/inspections/${item.id}/missed`, {
        comment: commentInput.value,
      })
      onMissed()
    } catch (err) {
      const msg = showFieldErrors(form, err)
      if (msg) {
        formErr.textContent = msg
        formErr.hidden = false
      }
    } finally {
      submitBtn.disabled = false
    }
  })

  card.append(form)
  return card
}

function renderDetail(item, onUpdated, onMissed, noticeText = '') {
  const frag = document.createDocumentFragment()
  if (noticeText) frag.append(el('p', 'notice-ok', noticeText))

  const card = el('section', `card${item.isUrgent && item.status !== 'inspected' ? ' urgent' : ''}`)
  const head = el('div', 'row-head')
  head.append(el('h1', '', `Огляд №${item.id}`))
  head.append(makeBadges(item))
  card.append(head)

  const grid = el('dl', 'detail-grid')
  addDetailRow(grid, 'Дата огляду', formatDate(item.inspectionDate))
  addDetailRow(grid, 'Клієнт', item.clientName)
  addDetailRow(grid, 'Телефон', makePhoneLink(item.phone))
  addDetailRow(grid, 'Адреса', item.address)
  addDetailRow(grid, 'Тип даху', formatRoof(item))
  addDetailRow(grid, 'Опис проблеми', item.description)
  card.append(grid)
  const actions = el('div', 'card-actions')
  actions.append(makeCallButton(item.phone))
  card.append(actions)
  frag.append(card)

  const reqPhotosCard = el('section', 'card')
  reqPhotosCard.append(el('h2', '', 'Фото із заявки'))
  if (item.requestPhotos.length) reqPhotosCard.append(makePhotoGrid(item.requestPhotos, 'Фото із заявки'))
  else reqPhotosCard.append(el('p', 'muted', 'Фото відсутні'))
  frag.append(reqPhotosCard)

  if (item.status === 'assigned') {
    frag.append(renderResultForm(item, onUpdated))
    frag.append(renderMissedForm(item, onMissed))
  } else if (item.status === 'inspected') {
    const resCard = el('section', 'card')
    resCard.append(el('h2', '', 'Результат огляду'))
    const resGrid = el('dl', 'detail-grid')
    addDetailRow(resGrid, 'Висновок', item.needsRepair ? 'Потрібен ремонт' : 'Ремонт не потрібен')
    if (item.resultComment) addDetailRow(resGrid, 'Коментар', item.resultComment)
    if (item.resultAt) addDetailRow(resGrid, 'Внесено', formatDateTime(item.resultAt))
    resCard.append(resGrid)
    if (item.resultPhotos.length) {
      resCard.append(makePhotoGrid(item.resultPhotos, 'Фото результату'))
    }
    frag.append(resCard)
  }

  return frag
}

function todayLocalYmd() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function start() {
  const user = await initStaffPage()
  if (!user) return

  const listView = document.getElementById('list-view')
  const detailView = document.getElementById('detail-view')
  const dateInput = document.getElementById('inspection-date')
  const dayChips = document.getElementById('day-chips')
  const daySubtitle = document.getElementById('day-subtitle')
  const listStatus = document.getElementById('list-status')
  const listContainer = document.getElementById('inspections-list')
  const detailContainer = document.getElementById('inspection-detail')
  const backButton = document.getElementById('back-to-list')

  dateInput.value = todayLocalYmd()

  function showDetailData(item, noticeText = '') {
    detailContainer.replaceChildren(renderDetail(item, showDetailData, loadList, noticeText))
    window.scrollTo(0, 0)
  }

  // Найближчі дні кнопками (сьогодні і 4 наступні робочі), для решти - календар (AC-8.4)
  const addDays = (ymd, days) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
  }
  const isWeekend = (ymd) => [0, 6].includes(new Date(`${ymd}T12:00:00Z`).getUTCDay())
  const weekdayFmt = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', timeZone: 'UTC' })
  const dayMonthFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' })

  function renderDayChips() {
    const today = todayLocalYmd()
    const days = [today]
    for (let offset = 1; days.length < 5 && offset < 14; offset++) {
      const ymd = addDays(today, offset)
      if (!isWeekend(ymd)) days.push(ymd)
    }
    dayChips.replaceChildren(
      ...days.map((ymd) => {
        const date = new Date(`${ymd}T12:00:00Z`)
        const chip = el('button', 'date-chip')
        chip.type = 'button'
        chip.dataset.date = ymd
        chip.append(
          el('span', 'wd', ymd === today ? 'Сьогодні' : weekdayFmt.format(date)),
          el('span', 'dm', dayMonthFmt.format(date).replace('.', '')),
        )
        chip.setAttribute('aria-pressed', String(ymd === dateInput.value))
        return chip
      }),
    )
  }

  dayChips.addEventListener('click', (e) => {
    const chip = e.target instanceof Element ? e.target.closest('.date-chip') : null
    if (!chip) return
    dateInput.value = chip.dataset.date
    loadList()
  })

  async function openDetail(id) {
    listView.hidden = true
    detailView.hidden = false
    detailContainer.replaceChildren(...skeletonCards(2))
    window.scrollTo(0, 0)
    try {
      const item = await api('GET', `/api/inspector/inspections/${id}`)
      showDetailData(item)
    } catch (err) {
      detailContainer.replaceChildren(el('p', 'form-error', err.message))
    }
  }

  async function loadList() {
    detailView.hidden = true
    listView.hidden = false
    const selectedDate = dateInput.value || todayLocalYmd()
    const isToday = selectedDate === todayLocalYmd()
    daySubtitle.textContent = isToday
      ? `На сьогодні (${formatDate(selectedDate)})`
      : `На ${formatDate(selectedDate)}`

    renderDayChips()
    listStatus.textContent = ''
    listStatus.className = 'muted'
    listContainer.replaceChildren(...skeletonCards(2))
    try {
      const items = await api('GET', `/api/inspector/inspections?date=${encodeURIComponent(selectedDate)}`)
      listContainer.replaceChildren(...items.map((item) => renderInspectionCard(item, openDetail)))
      if (!items.length) {
        listContainer.replaceChildren(
          emptyState(
            isToday ? 'На сьогодні оглядів немає' : 'На цей день оглядів немає',
            'Коли диспетчер призначить огляд, він зʼявиться тут.',
          ),
        )
      }
    } catch (err) {
      listContainer.replaceChildren()
      listStatus.textContent = err.message
      listStatus.className = 'form-error'
    }
  }

  dateInput.addEventListener('change', loadList)
  dateInput.addEventListener('click', () => {
    try {
      dateInput.showPicker()
    } catch {
      // старі браузери відкривають календар по іконці
    }
  })
  backButton.addEventListener('click', loadList)
  await loadList()
}

start()
