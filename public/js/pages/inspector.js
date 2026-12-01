import { api, apiForm, clearFieldErrors, showFieldErrors } from '../api.js'
import { initStaffPage } from '../staff.js'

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

function makeBadges(item) {
  const wrap = el('div', 'badges')
  if (item.isUrgent) wrap.append(el('span', 'badge badge-urgent', 'Термінова'))
  wrap.append(el('span', 'badge', STATUS_LABEL[item.status] ?? item.status))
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
  const card = el('article', `card request-item${item.isUrgent ? ' urgent' : ''}`)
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

  card.append(el('p', '', item.address))
  card.append(el('p', 'muted', formatRoof(item)))
  card.append(el('p', '', item.description))

  if (item.requestPhotos.length) {
    card.append(makePhotoGrid(item.requestPhotos, `Фото заявки №${item.id}`))
  }

  const openWrap = el('p')
  const openBtn = el('button', 'secondary', 'Відкрити огляд')
  openBtn.type = 'button'
  openWrap.append(openBtn)
  card.append(openWrap)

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

  const noLabel = el('label', 'check')
  const noRadio = document.createElement('input')
  noRadio.type = 'radio'
  noRadio.name = 'needsRepair'
  noRadio.value = 'false'
  noLabel.append(noRadio, document.createTextNode('Ремонт не потрібен'))

  const yesLabel = el('label', 'check')
  const yesRadio = document.createElement('input')
  yesRadio.type = 'radio'
  yesRadio.name = 'needsRepair'
  yesRadio.value = 'true'
  yesLabel.append(yesRadio, document.createTextNode('Потрібен ремонт'))

  const repairErr = el('p', 'field-error')
  repairErr.dataset.errorFor = 'needsRepair'
  repairErr.hidden = true

  const commentLabel = el('label', '', 'Коментар (обовʼязковий, якщо потрібен ремонт)')
  commentLabel.htmlFor = 'result-comment'
  const commentInput = document.createElement('textarea')
  commentInput.id = 'result-comment'
  commentInput.name = 'comment'
  const commentErr = el('p', 'field-error')
  commentErr.dataset.errorFor = 'comment'
  commentErr.hidden = true

  const photosLabel = el('label', '', 'Фото огляду (до 10 штук, JPEG або PNG, до 10 МБ)')
  photosLabel.htmlFor = 'result-photos'
  const photosInput = document.createElement('input')
  photosInput.id = 'result-photos'
  photosInput.type = 'file'
  photosInput.name = 'photos'
  photosInput.accept = 'image/jpeg,image/png'
  photosInput.multiple = true
  const photosErr = el('p', 'field-error')
  photosErr.dataset.errorFor = 'photos'
  photosErr.hidden = true

  const submitBtn = el('button', '', 'Зберегти результат')
  submitBtn.type = 'submit'
  const btnWrap = el('p')
  btnWrap.append(submitBtn)

  const formErr = el('p', 'form-error')
  formErr.hidden = true

  form.append(
    noLabel,
    yesLabel,
    repairErr,
    commentLabel,
    commentInput,
    commentErr,
    photosLabel,
    photosInput,
    photosErr,
    btnWrap,
    formErr,
  )

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearFieldErrors(form)
    formErr.textContent = ''
    formErr.hidden = true

    const fd = new FormData()
    const selected = form.querySelector('input[name="needsRepair"]:checked')
    if (selected) fd.append('needsRepair', selected.value)
    fd.append('comment', commentInput.value)
    for (const file of photosInput.files ?? []) {
      fd.append('photos', file)
    }

    submitBtn.disabled = true
    try {
      const updated = await apiForm('POST', `/api/inspector/inspections/${item.id}/result`, fd)
      onUpdated(updated)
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

function renderMissedForm(item, onMissed) {
  const card = el('section', 'card')
  card.append(el('h2', '', 'Огляд не відбувся'))

  const form = document.createElement('form')
  form.noValidate = true

  const commentLabel = el('label', '', 'Причина (обовʼязково)')
  commentLabel.htmlFor = 'missed-comment'
  const commentInput = document.createElement('textarea')
  commentInput.id = 'missed-comment'
  commentInput.name = 'comment'
  const commentErr = el('p', 'field-error')
  commentErr.dataset.errorFor = 'comment'
  commentErr.hidden = true

  const submitBtn = el('button', 'secondary', 'Огляд не відбувся')
  submitBtn.type = 'submit'
  const btnWrap = el('p')
  btnWrap.append(submitBtn)

  const formErr = el('p', 'form-error')
  formErr.hidden = true

  form.append(commentLabel, commentInput, commentErr, btnWrap, formErr)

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

function renderDetail(item, onUpdated, onMissed) {
  const frag = document.createDocumentFragment()

  const card = el('section', `card${item.isUrgent ? ' urgent' : ''}`)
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
  const todayBtn = document.getElementById('today-btn')
  const daySubtitle = document.getElementById('day-subtitle')
  const listStatus = document.getElementById('list-status')
  const listContainer = document.getElementById('inspections-list')
  const detailContainer = document.getElementById('inspection-detail')
  const backButton = document.getElementById('back-to-list')

  dateInput.value = todayLocalYmd()

  function showDetailData(item) {
    detailContainer.replaceChildren(renderDetail(item, showDetailData, loadList))
  }

  async function openDetail(id) {
    listView.hidden = true
    detailView.hidden = false
    detailContainer.replaceChildren(el('p', 'muted', 'Завантаження…'))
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

    listStatus.textContent = 'Завантаження…'
    listStatus.className = 'muted'
    try {
      const items = await api('GET', `/api/inspector/inspections?date=${encodeURIComponent(selectedDate)}`)
      listContainer.replaceChildren(...items.map((item) => renderInspectionCard(item, openDetail)))
      listStatus.textContent = items.length
        ? ''
        : isToday
          ? 'На сьогодні оглядів немає'
          : 'На обрану дату оглядів немає'
    } catch (err) {
      listStatus.textContent = err.message
      listStatus.className = 'form-error'
    }
  }

  dateInput.addEventListener('change', loadList)
  todayBtn.addEventListener('click', () => {
    dateInput.value = todayLocalYmd()
    loadList()
  })
  backButton.addEventListener('click', loadList)
  await loadList()
}

start()
