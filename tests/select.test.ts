// Спільний випадаючий список (T-15). Вигляд і поведінку перевіряє людина (чек-лист T-17);
// автоматично - те, що легко зламати непомітно: компонент доступний з клавіатури і для
// читачів екрана, пише вибір у звичайний <select>, і сторінки його справді підключають.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { config } from '../src/config.ts'

const read = (file: string) => fs.readFileSync(path.join(config.publicDir, file), 'utf8')

describe('T-15: спільний випадаючий список', () => {
  it('Інші вимоги: компонент доступний (listbox, опції, клавіатура)', () => {
    const source = read('js/select.js')
    expect(source).toContain('export function enhanceSelect')
    expect(source).toContain("'listbox'")
    expect(source).toContain("'option'")
    expect(source).toContain('aria-expanded')
    expect(source).toContain('aria-activedescendant')
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']) expect(source).toContain(`'${key}'`)
  })

  it('Інші вимоги: значення йде у звичайний <select> з подією change, тож форми працюють як раніше', () => {
    const source = read('js/select.js')
    expect(source).toContain('select.value =')
    expect(source).toContain("new Event('change'")
  })

  it('AC-6.1: вибір інспектора в картці заявки - спільний компонент', () => {
    const source = read('js/pages/dispatcher.js')
    expect(source).toContain("from '../select.js'")
    expect(source).toContain('enhanceSelect(select)')
  })

  it('AC-5.5 / AC-5.6: фільтри над списком заявок - спільний компонент', () => {
    const source = read('js/pages/dispatcher.js')
    expect(source).toContain('enhanceSelect(statusFilter)')
    expect(source).toContain('enhanceSelect(inspectorFilter)')
  })
})
