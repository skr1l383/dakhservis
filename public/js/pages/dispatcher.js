import { api } from '../api.js'
import { initStaffPage } from '../staff.js'

const STATUS_LABEL = {
  new: 'Нова',
  assigned: 'Призначена',
  inspected: 'Огляд проведено',
  cancelled: 'Скасована',
}

const ROOF_LABEL = {
  metal_tile: 'Металочерепиця',
  profiled_sheet: 'Профнастил',
  bitumen_tile: 'Бітумна черепиця',
  slate: 'Шифер',
  flat_soft: 'Плоска мʼяка покрівля',
  other: 'Інше',
}

const CANCELLED_BY_LABEL = {
  client: 'клієнт',
  dispatcher: 'диспетчер',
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

function makeBadges(item) {
  const wrap = el('div', 'badges')
  if (item.isUrgent) wrap.append(el('span', 'badge badge-urgent', 'Термінова'))
  wrap.append(el('span', 'badge', STATUS_LABEL[item.status] ?? item.status))
  if (item.missedAt) wrap.append(el('span', 'badge badge-missed', 'Огляд не відбувся'))
  return wrap
}

function makePhoneLink(phone) {
  const link = el('a', '', phone)
  link.href = `tel:${phone}`
  return link
}

function addDetailRow(grid, label, value) {
  const dt = el('dt', '', label)
  const dd = el('dd')
  if (value instanceof Node) dd.append(value)
  else dd.textContent = value
  grid.append(dt, dd)
}

function renderPhotosSection(title, photos) {
  const section = el('section', 'card')
  section.append(el('h2', '', title))
  if (!photos.length) {
    section.append(el('p', 'muted', 'Фото відсутні'))
    return section
  }
  const grid = el('div', 'photo-grid')
  for (const photo of photos) {
    const link = document.createElement('a')
    link.href = photo.url
    link.target = '_blank'
    link.rel = 'noopener'
    const img = document.createElement('img')
    img.src = photo.url
    img.alt = title
    img.loading = 'lazy'
    link.append(img)
    grid.append(link)
  }
  section.append(grid)
  return section
}

function renderRequestCard(item, onOpen) {
  const card = el('article', `card request-item${item.isUrgent ? ' urgent' : ''}`)
  card.tabIndex = 0
  card.setAttribute('role', 'button')

  const head = el('div', 'row-head')
  head.append(el('strong', '', `Заявка №${item.id}`))
  head.append(makeBadges(item))
  card.append(head)

  const meta = el('p', 'muted', `Подано: ${formatDateTime(item.createdAt)}`)
  card.append(meta)

  const clientLine = el('p')
  clientLine.append(`${item.clientName} · `)
  clientLine.append(makePhoneLink(item.phone))
  card.append(clientLine)

  card.append(el('p', '', `${item.address} · ${formatRoof(item)}`))

  if (item.inspectorName || item.inspectionDate) {
    const dateStr = item.inspectionDate ? formatDate(item.inspectionDate) : '—'
    card.append(el('p', 'muted', `Інспектор: ${item.inspectorName ?? '—'} · Дата огляду: ${dateStr}`))
  }

  if (item.missedAt) {
    card.append(el('p', 'form-error', `Огляд не відбувся: ${item.missedComment ?? ''}`))
  }

  if (item.status === 'cancelled') {
    const who = CANCELLED_BY_LABEL[item.cancelledBy] ?? item.cancelledBy ?? ''
    const reason = item.cancelReason ? ` (${item.cancelReason})` : ''
    card.append(el('p', 'muted', `Скасував: ${who}${reason}`))
  }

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

function renderDetail(req) {
  const frag = document.createDocumentFragment()

  const headerCard = el('section', `card${req.isUrgent ? ' urgent' : ''}`)
  const head = el('div', 'row-head')
  head.append(el('h1', '', `Заявка №${req.id}`))
  head.append(makeBadges(req))
  headerCard.append(head)

  const grid = el('dl', 'detail-grid')
  addDetailRow(grid, 'Подано', formatDateTime(req.createdAt))
  addDetailRow(grid, 'Клієнт', req.clientName)
  addDetailRow(grid, 'Телефон', makePhoneLink(req.phone))
  addDetailRow(grid, 'Адреса', req.address)
  addDetailRow(grid, 'Тип даху', formatRoof(req))
  addDetailRow(grid, 'Опис проблеми', req.description)
  addDetailRow(grid, 'Бажана дата', formatDate(req.desiredDate))

  if (req.inspectorName || req.inspectionDate) {
    addDetailRow(grid, 'Інспектор', req.inspectorName ?? '—')
    addDetailRow(grid, 'Дата огляду', req.inspectionDate ? formatDate(req.inspectionDate) : '—')
  }

  if (req.missedAt) {
    addDetailRow(grid, 'Огляд не відбувся', `${formatDateTime(req.missedAt)} — ${req.missedComment ?? ''}`)
  }

  if (req.status === 'cancelled') {
    const who = CANCELLED_BY_LABEL[req.cancelledBy] ?? req.cancelledBy ?? '—'
    addDetailRow(grid, 'Скасував', who)
    if (req.cancelReason) addDetailRow(grid, 'Причина скасування', req.cancelReason)
    if (req.cancelledAt) addDetailRow(grid, 'Дата скасування', formatDateTime(req.cancelledAt))
  }

  headerCard.append(grid)
  frag.append(headerCard)

  frag.append(renderPhotosSection('Фото від клієнта', req.requestPhotos))

  if (req.status === 'inspected') {
    const resCard = el('section', 'card')
    resCard.append(el('h2', '', 'Результат огляду'))
    const resGrid = el('dl', 'detail-grid')
    addDetailRow(resGrid, 'Висновок', req.needsRepair ? 'Потрібен ремонт' : 'Ремонт не потрібен')
    if (req.resultComment) addDetailRow(resGrid, 'Коментар інспектора', req.resultComment)
    if (req.resultAt) addDetailRow(resGrid, 'Дата внесення', formatDateTime(req.resultAt))
    if (req.resultCorrectedAt) addDetailRow(resGrid, 'Виправлено диспетчером', formatDateTime(req.resultCorrectedAt))
    resCard.append(resGrid)
    frag.append(resCard)
    frag.append(renderPhotosSection('Фото інспектора', req.resultPhotos))
  }

  return frag
}

async function start() {
  const user = await initStaffPage()
  if (!user) return

  const listView = document.getElementById('list-view')
  const detailView = document.getElementById('detail-view')
  const listStatus = document.getElementById('list-status')
  const listContainer = document.getElementById('requests-list')
  const detailContainer = document.getElementById('request-detail')
  const backButton = document.getElementById('back-to-list')

  async function openDetail(id) {
    listView.hidden = true
    detailView.hidden = false
    detailContainer.replaceChildren(el('p', 'muted', 'Завантаження…'))
    try {
      const req = await api('GET', `/api/dispatcher/requests/${id}`)
      detailContainer.replaceChildren(renderDetail(req))
    } catch (err) {
      detailContainer.replaceChildren(el('p', 'form-error', err.message))
    }
  }

  async function loadList() {
    detailView.hidden = true
    listView.hidden = false
    listStatus.textContent = 'Завантаження…'
    listStatus.className = 'muted'
    try {
      const items = await api('GET', '/api/dispatcher/requests')
      listContainer.replaceChildren(...items.map((item) => renderRequestCard(item, openDetail)))
      listStatus.textContent = items.length ? '' : 'Заявок поки немає'
    } catch (err) {
      listStatus.textContent = err.message
      listStatus.className = 'form-error'
    }
  }

  backButton.addEventListener('click', loadList)
  await loadList()
}

start()
