export const ROLE = {
  DISPATCHER: 'dispatcher',
  INSPECTOR: 'inspector',
} as const
export type Role = (typeof ROLE)[keyof typeof ROLE]

export const STATUS = {
  NEW: 'new',
  ASSIGNED: 'assigned',
  INSPECTED: 'inspected',
  CANCELLED: 'cancelled',
} as const
export type Status = (typeof STATUS)[keyof typeof STATUS]

export const ROOF_TYPE = {
  METAL_TILE: 'metal_tile',
  PROFILED_SHEET: 'profiled_sheet',
  BITUMEN_TILE: 'bitumen_tile',
  SLATE: 'slate',
  FLAT_SOFT: 'flat_soft',
  OTHER: 'other',
} as const
export type RoofType = (typeof ROOF_TYPE)[keyof typeof ROOF_TYPE]

export const CANCELLED_BY = {
  CLIENT: 'client',
  DISPATCHER: 'dispatcher',
} as const

export const PHOTO_KIND = {
  REQUEST: 'request',
  RESULT: 'result',
} as const
export type PhotoKind = (typeof PHOTO_KIND)[keyof typeof PHOTO_KIND]

export const MAX_INSPECTIONS_PER_DAY = 4
export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024
export const MAX_REQUEST_PHOTOS = 5
export const MAX_RESULT_PHOTOS = 10
/** Бажану дату клієнт обирає не далі ніж на стільки днів від сьогодні (AC-1.6). */
export const DESIRED_DATE_MAX_DAYS = 30

/** Найбільша довжина текстових полів заявки (plan.md, «Поля заявки»). */
export const REQUEST_FIELD_MAX = {
  CLIENT_NAME: 100,
  ADDRESS: 300,
  ROOF_TYPE_OTHER: 100,
  DESCRIPTION: 2000,
} as const
