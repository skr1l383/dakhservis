// Вибір фото з мініатюрами (T-18) для форм працівників: область «натисніть або перетягніть»,
// мініатюри з кнопкою «прибрати», додавання кількома заходами (на телефоні зручніше по одному).
// Сервер усе перевіряє сам; тут лише миттєві підказки, щоб не завантажувати зайве.

const MAX_PHOTO_BYTES = 10 * 1024 * 1024
const PHOTO_TYPES = ['image/jpeg', 'image/png']

const formatSize = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${(bytes / 1024 / 1024).toFixed(1)} МБ`

/**
 * Повертає { element, files, clear }: element вставити у форму, files() - вибрані File для FormData.
 * errorHolder - елемент data-error-for="photos", куди класти підказку.
 */
export function createPhotoPicker({ id, max, title = 'Додайте фото', errorHolder }) {
  let selected = [] // { file, url }

  const wrap = document.createElement('div')
  wrap.className = 'photo-picker'

  const zone = document.createElement('label')
  zone.className = 'dropzone'
  zone.htmlFor = id
  const input = document.createElement('input')
  input.type = 'file'
  input.id = id
  input.name = 'photos'
  input.accept = 'image/jpeg,image/png'
  input.multiple = true
  input.className = 'visually-hidden'
  const icon = document.createElement('span')
  icon.className = 'dropzone-icon'
  icon.setAttribute('aria-hidden', 'true')
  const zoneTitle = document.createElement('span')
  zoneTitle.className = 'dropzone-title'
  const sub = document.createElement('span')
  sub.className = 'dropzone-sub'
  sub.innerHTML = `<span class="link">Зробіть фото чи виберіть</span> · до ${max} фото JPEG чи PNG, до 10 МБ`
  zone.append(input, icon, zoneTitle, sub)

  const thumbs = document.createElement('ul')
  thumbs.className = 'thumbs'
  const count = document.createElement('div')
  count.className = 'photo-count'
  wrap.append(zone, thumbs, count)

  function showError(message) {
    if (!errorHolder) return
    errorHolder.textContent = message
    errorHolder.hidden = !message
    if (message) zone.setAttribute('aria-invalid', 'true')
    else zone.removeAttribute('aria-invalid')
  }

  function render() {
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
        remove.addEventListener('click', () => {
          URL.revokeObjectURL(selected[index].url)
          selected.splice(index, 1)
          showError('')
          render()
        })
        item.append(img, size, remove)
        return item
      }),
    )
    thumbs.hidden = selected.length === 0
    count.hidden = selected.length === 0
    count.textContent = `${selected.length} з ${max} фото`
    const full = selected.length >= max
    zone.dataset.full = String(full)
    input.disabled = full
    zoneTitle.textContent = full ? 'Додано максимум фото' : selected.length ? 'Додати ще фото' : title
  }

  function add(files) {
    let problem = ''
    for (const file of files) {
      if (!PHOTO_TYPES.includes(file.type)) problem ||= `Файл «${file.name}» не є фото JPEG чи PNG`
      else if (file.size > MAX_PHOTO_BYTES) problem ||= `Фото «${file.name}» більше 10 МБ`
      else if (selected.length >= max) problem ||= `Можна додати не більше ${max} фото`
      else selected.push({ file, url: URL.createObjectURL(file) })
    }
    showError(problem)
    render()
  }

  input.addEventListener('change', () => {
    add([...input.files])
    input.value = '' // щоб той самий файл можна було вибрати знову після «прибрати»
  })
  for (const type of ['dragenter', 'dragover']) {
    zone.addEventListener(type, (e) => {
      e.preventDefault()
      if (!input.disabled) zone.classList.add('dragover')
    })
  }
  for (const type of ['dragleave', 'drop']) zone.addEventListener(type, () => zone.classList.remove('dragover'))
  zone.addEventListener('drop', (e) => {
    e.preventDefault()
    if (!input.disabled) add([...e.dataTransfer.files])
  })

  render()
  return {
    element: wrap,
    files: () => selected.map((s) => s.file),
    clear() {
      for (const s of selected) URL.revokeObjectURL(s.url)
      selected = []
      showError('')
      render()
    },
  }
}
