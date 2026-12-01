import { api } from '../api.js'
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

function renderDetail(item) {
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

  if (item.status === 'inspected') {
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

  async function openDetail(id) {
    listView.hidden = true
    detailView.hidden = false
    detailContainer.replaceChildren(el('p', 'muted', 'Завантаження…'))
    try {
      const item = await api('GET', `/api/inspector/inspections/${id}`)
      detailContainer.replaceChildren(renderDetail(item))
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
