import { api, clearFieldErrors, showFieldErrors } from '../api.js'
import { enhanceSelect } from '../select.js'
import { initStaffPage } from '../staff.js'
import { emptyState, skeletonCards } from '../ui.js'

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
  wrap.append(el('span', `badge badge-${item.status}`, STATUS_LABEL[item.status] ?? item.status))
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
  // Закриті заявки приглушені: термінова, але вже проведена чи скасована, не тягне на себе увагу
  const closed = item.status === 'inspected' || item.status === 'cancelled'
  const card = el('article', `card request-item${item.isUrgent && !closed ? ' urgent' : ''}${closed ? ' closed' : ''}`)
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

function renderAssignmentSection(req, inspectors, onUpdated, noticeText) {
  const card = el('section', 'card')
  card.append(el('h2', '', req.status === 'assigned' ? 'Перепризначення огляду' : 'Призначення огляду'))

  const form = document.createElement('form')
  form.noValidate = true

  const inspLabel = el('label', '', 'Інспектор')
  inspLabel.htmlFor = 'assign-inspector'
  const select = document.createElement('select')
  select.id = 'assign-inspector'
  select.name = 'inspectorId'
  const emptyOpt = document.createElement('option')
  emptyOpt.value = ''
  emptyOpt.textContent = 'Оберіть інспектора'
  select.append(emptyOpt)
  for (const insp of inspectors) {
    const opt = document.createElement('option')
    opt.value = String(insp.id)
    opt.textContent = insp.name
    if (req.inspectorId === insp.id) opt.selected = true
    select.append(opt)
  }
  const inspErr = el('p', 'field-error')
  inspErr.dataset.errorFor = 'inspectorId'
  inspErr.hidden = true

  const dateLabel = el('label', '', 'Дата огляду')
  dateLabel.htmlFor = 'assign-date'
  const dateInput = document.createElement('input')
  dateInput.id = 'assign-date'
  dateInput.type = 'date'
  dateInput.name = 'date'
  dateInput.value = req.inspectionDate ?? req.desiredDate ?? ''
  const dateErr = el('p', 'field-error')
  dateErr.dataset.errorFor = 'date'
  dateErr.hidden = true

  const submitBtn = el('button', '', req.status === 'assigned' ? 'Зберегти призначення' : 'Призначити')
  submitBtn.type = 'submit'
  const btnWrap = el('p')
  btnWrap.append(submitBtn)

  const formErr = el('p', 'form-error')
  formErr.hidden = true
  const okMsg = el('p', 'success', noticeText || '')
  okMsg.hidden = !noticeText

  form.append(inspLabel, select, inspErr, dateLabel, dateInput, dateErr, btnWrap, formErr, okMsg)
  enhanceSelect(select)

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearFieldErrors(form)
    formErr.textContent = ''
    formErr.hidden = true
    okMsg.textContent = ''
    okMsg.hidden = true
    submitBtn.disabled = true
    try {
      const updated = await api('PUT', `/api/dispatcher/requests/${req.id}/assignment`, {
        inspectorId: select.value ? Number(select.value) : null,
        date: dateInput.value,
      })
      onUpdated(updated, 'Призначення збережено')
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

// T-10: терміновість (AC-7.4, AC-7.5) і скасування з причиною (AC-7.1 – AC-7.3)
function renderActionsSection(req, onUpdated) {
  const card = el('section', 'card')
  card.append(el('h2', '', 'Дії із заявкою'))

  const urgentRow = el('div', 'action-row')
  urgentRow.append(
    el(
      'p',
      'muted',
      req.isUrgent
        ? 'Заявка термінова і стоїть угорі списку.'
        : 'Якщо в клієнта тече зараз, позначте заявку терміновою: вона підніметься вгору списку.',
    ),
  )
  const urgentBtn = el('button', 'secondary', req.isUrgent ? 'Зняти позначку «Термінова»' : 'Позначити терміновою')
  urgentBtn.type = 'button'
  const urgentErr = el('p', 'form-error')
  urgentErr.hidden = true
  urgentBtn.addEventListener('click', async () => {
    urgentBtn.disabled = true
    urgentErr.hidden = true
    try {
      const updated = await api('PUT', `/api/dispatcher/requests/${req.id}/urgent`, { urgent: !req.isUrgent })
      onUpdated(updated, updated.isUrgent ? 'Заявку позначено терміновою' : 'Позначку «Термінова» знято')
    } catch (err) {
      urgentErr.textContent = err.message
      urgentErr.hidden = false
    } finally {
      urgentBtn.disabled = false
    }
  })
  urgentRow.append(urgentBtn, urgentErr)
  card.append(urgentRow)

  // Скасувати можна лише до огляду; сервер перевіряє це сам, тут лише не показуємо зайвого
  if (req.status === 'new' || req.status === 'assigned') {
    const form = document.createElement('form')
    form.noValidate = true
    form.className = 'cancel-form'

    const label = el('label', '', 'Причина скасування')
    label.htmlFor = 'cancel-reason'
    const reason = document.createElement('textarea')
    reason.id = 'cancel-reason'
    reason.name = 'reason'
    reason.maxLength = 500
    reason.rows = 2
    reason.placeholder = 'Наприклад: дубль заявки № 12, адреса поза межами області'
    const hint = el('p', 'hint', 'Клієнт побачить цю причину у статусі своєї заявки.')
    const reasonErr = el('p', 'field-error')
    reasonErr.dataset.errorFor = 'reason'
    reasonErr.hidden = true

    const cancelBtn = el('button', 'danger', 'Скасувати заявку')
    cancelBtn.type = 'submit'
    const btnWrap = el('p')
    btnWrap.append(cancelBtn)
    const formErr = el('p', 'form-error')
    formErr.hidden = true

    form.append(label, reason, hint, reasonErr, btnWrap, formErr)
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      clearFieldErrors(form)
      formErr.hidden = true
      cancelBtn.disabled = true
      try {
        const updated = await api('POST', `/api/dispatcher/requests/${req.id}/cancel`, { reason: reason.value })
        onUpdated(updated, 'Заявку скасовано. Клієнт побачить причину у статусі заявки.')
      } catch (err) {
        const msg = showFieldErrors(form, err)
        if (msg) {
          formErr.textContent = msg
          formErr.hidden = false
        }
      } finally {
        cancelBtn.disabled = false
      }
    })
    card.append(form)
  }

  return card
}

// T-14: виправлення результату (AC-11.2, AC-11.3). Форма прихована за кнопкою, щоб результат
// інспектора не змінили випадково.
function renderCorrection(req, onUpdated) {
  const wrap = el('div', 'correction')

  const openBtn = el('button', 'secondary', 'Виправити результат')
  openBtn.type = 'button'

  const form = document.createElement('form')
  form.noValidate = true
  form.className = 'correction-form'
  form.hidden = true

  const fieldset = el('fieldset', 'roof-types')
  fieldset.append(el('legend', '', 'Висновок'))
  const tiles = el('div', 'tiles tiles-2')
  for (const [value, title, sub] of [
    ['true', 'Потрібен ремонт', 'Коментар обовʼязковий'],
    ['false', 'Ремонт не потрібен', 'Коментар за бажанням'],
  ]) {
    const tile = el('label', 'tile')
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'needsRepair'
    radio.value = value
    // defaultChecked і defaultValue - щоб «Скасувати» (form.reset) повертало збережений результат
    radio.defaultChecked = String(Boolean(req.needsRepair)) === value
    tile.append(radio, el('span', 'tile-title', title), el('span', 'tile-sub', sub))
    tiles.append(tile)
  }
  const repairErr = el('p', 'field-error')
  repairErr.dataset.errorFor = 'needsRepair'
  repairErr.hidden = true
  fieldset.append(tiles, repairErr)

  const commentLabel = el('label', '', 'Коментар')
  commentLabel.htmlFor = 'correction-comment'
  const comment = document.createElement('textarea')
  comment.id = 'correction-comment'
  comment.name = 'comment'
  comment.maxLength = 2000
  comment.defaultValue = req.resultComment ?? ''
  const commentErr = el('p', 'field-error')
  commentErr.dataset.errorFor = 'comment'
  commentErr.hidden = true
  const hint = el('p', 'hint', 'Клієнт побачить виправлений висновок і коментар. Фото інспектора не змінюються.')

  const saveBtn = el('button', '', 'Зберегти виправлення')
  saveBtn.type = 'submit'
  const closeBtn = el('button', 'secondary', 'Скасувати')
  closeBtn.type = 'button'
  const actions = el('p', 'confirm-actions')
  actions.append(saveBtn, closeBtn)
  const formErr = el('p', 'form-error')
  formErr.hidden = true

  form.append(fieldset, commentLabel, comment, commentErr, hint, actions, formErr)

  openBtn.addEventListener('click', () => {
    openBtn.hidden = true
    form.hidden = false
    comment.focus()
  })
  closeBtn.addEventListener('click', () => {
    form.reset()
    clearFieldErrors(form)
    form.hidden = true
    openBtn.hidden = false
    openBtn.focus()
  })

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    clearFieldErrors(form)
    formErr.hidden = true
    saveBtn.disabled = true
    const checked = form.querySelector('input[name="needsRepair"]:checked')
    try {
      const updated = await api('PUT', `/api/dispatcher/requests/${req.id}/result`, {
        needsRepair: checked ? checked.value === 'true' : null,
        comment: comment.value,
      })
      onUpdated(updated, 'Результат виправлено. Клієнт бачить новий висновок.')
    } catch (err) {
      const msg = showFieldErrors(form, err)
      if (msg) {
        formErr.textContent = msg
        formErr.hidden = false
      }
    } finally {
      saveBtn.disabled = false
    }
  })

  wrap.append(openBtn, form)
  return wrap
}

function renderDetail(req, inspectors, onUpdated, noticeText = '') {
  const frag = document.createDocumentFragment()

  // Повідомлення про успішну дію - вгорі картки: після скасування блоку призначення вже немає
  if (noticeText) frag.append(el('p', 'notice-ok', noticeText))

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

  if (req.status === 'new' || req.status === 'assigned') {
    frag.append(renderAssignmentSection(req, inspectors, onUpdated, ''))
  }

  frag.append(renderActionsSection(req, onUpdated))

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
    resCard.append(renderCorrection(req, onUpdated))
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

  let inspectors = []
  try {
    inspectors = await api('GET', '/api/dispatcher/inspectors')
  } catch {
    inspectors = []
  }

  function showDetailData(req, noticeText = '') {
    detailContainer.replaceChildren(renderDetail(req, inspectors, showDetailData, noticeText))
    // Повідомлення про дію - угорі картки, тож показуємо її з початку
    if (noticeText) window.scrollTo(0, 0)
  }

  async function openDetail(id) {
    listView.hidden = true
    detailView.hidden = false
    detailContainer.replaceChildren(...skeletonCards(2))
    window.scrollTo(0, 0)
    try {
      const req = await api('GET', `/api/dispatcher/requests/${id}`)
      showDetailData(req)
    } catch (err) {
      detailContainer.replaceChildren(el('p', 'form-error', err.message))
    }
  }

  // T-15: фільтри за статусом (AC-5.5) і за інспектором (AC-5.6). Фільтрує сервер,
  // сторінка лише передає вибране; порожнє значення - «усі».
  const statusFilter = document.getElementById('filter-status')
  const inspectorFilter = document.getElementById('filter-inspector')
  for (const insp of inspectors) {
    const opt = document.createElement('option')
    opt.value = String(insp.id)
    opt.textContent = insp.name
    inspectorFilter.append(opt)
  }
  enhanceSelect(statusFilter)
  enhanceSelect(inspectorFilter)

  function listQuery() {
    const params = new URLSearchParams()
    if (statusFilter.value) params.set('status', statusFilter.value)
    if (inspectorFilter.value) params.set('inspectorId', inspectorFilter.value)
    const query = params.toString()
    return query ? `?${query}` : ''
  }

  async function loadList() {
    detailView.hidden = true
    listView.hidden = false
    listStatus.textContent = ''
    listStatus.className = 'muted'
    listContainer.replaceChildren(...skeletonCards(3))
    try {
      const query = listQuery()
      const items = await api('GET', `/api/dispatcher/requests${query}`)
      listContainer.replaceChildren(...items.map((item) => renderRequestCard(item, openDetail)))
      if (!items.length) {
        listContainer.replaceChildren(
          query
            ? emptyState('Немає заявок за цими фільтрами', 'Спробуйте інший статус чи інспектора.')
            : emptyState('Заявок поки немає', 'Нові заявки з сайту і за дзвінком зʼявляться тут.'),
        )
      }
    } catch (err) {
      listContainer.replaceChildren()
      listStatus.textContent = err.message
      listStatus.className = 'form-error'
    }
  }

  statusFilter.addEventListener('change', loadList)
  inspectorFilter.addEventListener('change', loadList)
  backButton.addEventListener('click', loadList)
  await loadList()
}

start()
