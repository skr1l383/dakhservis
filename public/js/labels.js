// Підписи для значень з API, спільні для сторінок клієнта.
export const ROOF_LABEL = {
  metal_tile: 'Металочерепиця',
  profiled_sheet: 'Профнастил',
  bitumen_tile: 'Бітумна черепиця',
  slate: 'Шифер',
  flat_soft: 'Плоска мʼяка покрівля',
  other: 'Інше',
}

export function roofText(roofType, roofTypeOther) {
  const base = ROOF_LABEL[roofType] ?? roofType
  return roofType === 'other' && roofTypeOther ? `${base}: ${roofTypeOther}` : base
}

/** 2026-12-05 → 05.12.2026 */
export function formatYmd(ymd) {
  const [y, m, d] = ymd.split('-')
  return `${d}.${m}.${y}`
}

/** Момент часу з сервера → дата за Києвом, 01.12.2026 */
export function formatInstant(iso) {
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso))
}
