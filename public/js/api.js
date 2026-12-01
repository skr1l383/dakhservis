// Запити до сервера. Помилка перетворюється на ApiError з людським повідомленням і полями,
// щоб сторінка могла показати помилку біля потрібного поля.
export class ApiError extends Error {
  constructor(message, status, code, details = []) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

async function send(url, options) {
  let res
  try {
    res = await fetch(url, { credentials: 'same-origin', ...options })
  } catch {
    throw new ApiError('Немає зв\'язку з сервером. Перевірте інтернет і спробуйте ще раз.', 0, 'NETWORK')
  }
  if (res.status === 204) return null
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const error = body.error ?? {}
    throw new ApiError(error.message ?? `Помилка сервера (${res.status})`, res.status, error.code, error.details ?? [])
  }
  return body.data
}

export function api(method, url, body) {
  return send(url, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

/** Для форм з фото: браузер сам ставить multipart/form-data. */
export function apiForm(method, url, formData) {
  return send(url, { method, body: formData })
}

/** Показує помилки біля полів форми; повертає текст для загальної помилки, якщо поля не знайшлося. */
export function showFieldErrors(form, error) {
  clearFieldErrors(form)
  const leftovers = []
  for (const { field, message } of error.details ?? []) {
    const input = form.elements.namedItem(field)
    const holder = form.querySelector(`[data-error-for="${field}"]`)
    if (input && 'setAttribute' in input) input.setAttribute('aria-invalid', 'true')
    if (holder) {
      holder.textContent = message
      holder.hidden = false
    } else {
      leftovers.push(message)
    }
  }
  const first = form.querySelector('[aria-invalid="true"]')
  first?.focus()
  return leftovers.length ? leftovers.join('. ') : error.details?.length ? '' : error.message
}

export function clearFieldErrors(form) {
  for (const el of form.querySelectorAll('[aria-invalid="true"]')) el.removeAttribute('aria-invalid')
  for (const el of form.querySelectorAll('[data-error-for]')) {
    el.textContent = ''
    el.hidden = true
  }
}
