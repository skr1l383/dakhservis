import { describe, expect, it } from 'vitest'
import { addDays, checkDesiredDate, todayKyiv } from '../src/utils/dates.ts'
import { setNow } from './helpers.ts'

describe('Дати за київським часом', () => {
  it('AC-1.5: «сьогодні» береться за Києвом, а не за UTC', () => {
    // 00:30 у Києві 1 грудня - це ще 30 листопада за UTC
    setNow('2026-12-01T00:30:00+02:00')
    expect(todayKyiv()).toBe('2026-12-01')
    setNow('2026-12-01T23:30:00+02:00')
    expect(todayKyiv()).toBe('2026-12-01')
  })

  it('AC-1.6: addDays переходить через межі місяця і року', () => {
    expect(addDays('2026-12-01', 30)).toBe('2026-12-31')
    expect(addDays('2026-12-01', 31)).toBe('2027-01-01')
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })
})

describe('US-1: правило бажаної дати (сьогодні вівторок 01.12.2026)', () => {
  const at = () => setNow('2026-12-01T10:00:00+02:00')

  it('AC-1.5: сьогодні і минуле → too_early', () => {
    at()
    expect(checkDesiredDate('2026-12-01')).toBe('too_early')
    expect(checkDesiredDate('2026-11-30')).toBe('too_early')
  })

  it('AC-1.5: завтра можна', () => {
    at()
    expect(checkDesiredDate('2026-12-02')).toBeNull()
  })

  it('AC-1.6: рівно 30 днів можна, 31 - уже too_late', () => {
    at()
    expect(checkDesiredDate('2026-12-31')).toBeNull()
    expect(checkDesiredDate('2027-01-01')).toBe('too_late')
  })

  it('AC-1.7: субота і неділя → weekend', () => {
    at()
    expect(checkDesiredDate('2026-12-05')).toBe('weekend')
    expect(checkDesiredDate('2026-12-06')).toBe('weekend')
    expect(checkDesiredDate('2026-12-07')).toBeNull()
  })

  it('AC-1.5: о 23:30 за Києвом «завтра» - це наступний день за Києвом', () => {
    setNow('2026-12-01T23:30:00+02:00')
    expect(checkDesiredDate('2026-12-01')).toBe('too_early')
    expect(checkDesiredDate('2026-12-02')).toBeNull()
  })

  it.each(['', '2026-13-01', '2026-02-30', '01.12.2026', '2026-1-5', 'завтра'])(
    'AC-1.2: «%s» - не дата → invalid',
    (raw) => {
      at()
      expect(checkDesiredDate(raw)).toBe('invalid')
    },
  )
})
