// AC-12.1, AC-12.2: вхід диспетчера та інспекторів.
import { api, clearFieldErrors, showFieldErrors } from '../api.js'

const form = document.getElementById('login-form')
const formError = document.getElementById('form-error')

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  clearFieldErrors(form)
  formError.hidden = true
  const button = form.querySelector('button')
  button.disabled = true
  try {
    const user = await api('POST', '/api/auth/login', {
      login: form.login.value,
      password: form.password.value,
    })
    location.href = user.home
  } catch (error) {
    const text = showFieldErrors(form, error)
    if (text) {
      formError.textContent = text
      formError.hidden = false
    }
  } finally {
    button.disabled = false
  }
})
