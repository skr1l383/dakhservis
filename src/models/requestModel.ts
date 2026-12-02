import { getDb } from '../db/connect.ts'
import { STATUS, type RoofType, type Status } from '../constants.ts'

export interface DispatcherRequestRow {
  id: number
  client_name: string
  phone: string
  address: string
  roof_type: RoofType
  roof_type_other: string | null
  description: string
  desired_date: string
  is_urgent: number
  consent: number
  created_by_user_id: number | null
  created_at: string
  status: Status
  inspector_id: number | null
  inspector_name: string | null
  inspection_date: string | null
  missed_comment: string | null
  missed_at: string | null
  cancelled_by: string | null
  cancel_reason: string | null
  cancelled_at: string | null
  needs_repair: number | null
  result_comment: string | null
  result_at: string | null
  result_corrected_at: string | null
}

export interface DispatcherListFilters {
  status?: Status
  inspectorId?: number
}

/** Список диспетчера; фільтри T-15 необов'язкові і діють разом, порядок той самий (AC-5.2). */
export function listDispatcherRequests(filters: DispatcherListFilters = {}): DispatcherRequestRow[] {
  const where: string[] = []
  const params: (string | number)[] = []
  if (filters.status) {
    where.push('r.status = ?')
    params.push(filters.status)
  }
  if (filters.inspectorId) {
    where.push('r.inspector_id = ?')
    params.push(filters.inspectorId)
  }
  return getDb()
    .prepare(
      `SELECT r.*, u.name AS inspector_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.inspector_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY r.is_urgent DESC, r.created_at ASC, r.id ASC`,
    )
    .all(...params) as unknown as DispatcherRequestRow[]
}

export function findDispatcherRequestById(id: number): DispatcherRequestRow | undefined {
  return getDb()
    .prepare(
      `SELECT r.*, u.name AS inspector_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.inspector_id
       WHERE r.id = ?`,
    )
    .get(id) as DispatcherRequestRow | undefined
}

export function countInspectorDayLoad(
  inspectorId: number,
  inspectionDate: string,
  excludeRequestId: number,
): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS count
       FROM requests
       WHERE inspector_id = ?
         AND inspection_date = ?
         AND status IN (?, ?)
         AND id != ?`,
    )
    .get(inspectorId, inspectionDate, STATUS.ASSIGNED, STATUS.INSPECTED, excludeRequestId) as {
    count: number
  }
  return row.count
}

export function assignRequest(id: number, inspectorId: number, inspectionDate: string): void {
  getDb()
    .prepare(
      `UPDATE requests
       SET status = ?,
           inspector_id = ?,
           inspection_date = ?,
           missed_comment = NULL,
           missed_at = NULL
       WHERE id = ?`,
    )
    .run(STATUS.ASSIGNED, inspectorId, inspectionDate, id)
}

export function listInspectorInspections(inspectorId: number, inspectionDate: string): DispatcherRequestRow[] {
  return getDb()
    .prepare(
      `SELECT r.*, u.name AS inspector_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.inspector_id
       WHERE r.inspector_id = ?
         AND r.inspection_date = ?
         AND r.status IN (?, ?)
       ORDER BY r.is_urgent DESC, r.created_at ASC, r.id ASC`,
    )
    .all(inspectorId, inspectionDate, STATUS.ASSIGNED, STATUS.INSPECTED) as unknown as DispatcherRequestRow[]
}

export function findInspectorInspectionById(id: number, inspectorId: number): DispatcherRequestRow | undefined {
  return getDb()
    .prepare(
      `SELECT r.*, u.name AS inspector_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.inspector_id
       WHERE r.id = ?
         AND r.inspector_id = ?
         AND r.status IN (?, ?)`,
    )
    .get(id, inspectorId, STATUS.ASSIGNED, STATUS.INSPECTED) as DispatcherRequestRow | undefined
}

export function saveInspectionResult(
  id: number,
  needsRepair: boolean,
  comment: string | null,
  resultAt: string,
): void {
  getDb()
    .prepare(
      `UPDATE requests
       SET status = ?,
           needs_repair = ?,
           result_comment = ?,
           result_at = ?
       WHERE id = ?`,
    )
    .run(STATUS.INSPECTED, needsRepair ? 1 : 0, comment, resultAt, id)
}

export function markInspectionMissed(id: number, comment: string, missedAt: string): void {
  getDb()
    .prepare(
      `UPDATE requests
       SET status = ?,
           inspector_id = NULL,
           inspection_date = NULL,
           missed_comment = ?,
           missed_at = ?
       WHERE id = ?`,
    )
    .run(STATUS.NEW, comment, missedAt, id)
}

export interface NewRequestRow {
  client_name: string
  phone: string
  address: string
  roof_type: RoofType
  roof_type_other: string | null
  description: string
  desired_date: string
  is_urgent: boolean
  created_by_user_id: number | null
  created_at: string
}

export interface ClientRequestRow {
  id: number
  status: Status
  created_at: string
  address: string
  roof_type: RoofType
  roof_type_other: string | null
  desired_date: string
  inspection_date: string | null
  needs_repair: number | null
  result_comment: string | null
  cancelled_by: string | null
  cancel_reason: string | null
}

/**
 * Заявка для клієнта: шукаємо одразу за номером і телефоном, тож чужу заявку цей запит
 * не поверне взагалі. Вибираємо лише поля, які клієнту можна бачити (plan.md).
 */
export function findClientRequest(id: number, phone: string): ClientRequestRow | undefined {
  return getDb()
    .prepare(
      `SELECT id, status, created_at, address, roof_type, roof_type_other, desired_date,
              inspection_date, needs_repair, result_comment, cancelled_by, cancel_reason
       FROM requests
       WHERE id = ? AND phone = ?`,
    )
    .get(id, phone) as ClientRequestRow | undefined
}

/**
 * Скасовує заявку, лише якщо вона ще «Нова» або «Призначена» (перевірка в тому самому UPDATE,
 * тож одночасна зміна статусу іншою людиною не проскочить). Інспектор і дата прибираються:
 * за моделлю даних вони є лише в assigned і inspected (plan.md). Повертає, чи скасовано.
 */
export function cancelActiveRequest(
  id: number,
  cancelledBy: 'client' | 'dispatcher',
  reason: string | null,
  cancelledAt: string,
): boolean {
  const result = getDb()
    .prepare(
      `UPDATE requests
       SET status = ?, cancelled_by = ?, cancel_reason = ?, cancelled_at = ?,
           inspector_id = NULL, inspection_date = NULL
       WHERE id = ? AND status IN (?, ?)`,
    )
    .run(STATUS.CANCELLED, cancelledBy, reason, cancelledAt, id, STATUS.NEW, STATUS.ASSIGNED)
  return result.changes > 0
}

/**
 * Виправлення результату диспетчером (AC-11.2): лише для проведеного огляду. result_at лишається
 * часом огляду, а час виправлення - окремо (клієнт його не бачить, Р-7). Повертає, чи виправлено.
 */
export function correctInspectionResult(
  id: number,
  needsRepair: boolean,
  comment: string | null,
  correctedAt: string,
): boolean {
  const result = getDb()
    .prepare(
      `UPDATE requests SET needs_repair = ?, result_comment = ?, result_corrected_at = ?
       WHERE id = ? AND status = ?`,
    )
    .run(needsRepair ? 1 : 0, comment, correctedAt, id, STATUS.INSPECTED)
  return result.changes > 0
}

/** Ставить або знімає позначку «термінова» (AC-7.4, AC-7.5). Повертає, чи знайдено заявку. */
export function setRequestUrgent(id: number, urgent: boolean): boolean {
  const result = getDb().prepare('UPDATE requests SET is_urgent = ? WHERE id = ?').run(urgent ? 1 : 0, id)
  return result.changes > 0
}

/** Нова заявка завжди «Нова» і зі згодою (без згоди її не створити, AC-1.3). Повертає номер. */
export function insertNewRequest(row: NewRequestRow): number {
  const result = getDb()
    .prepare(
      `INSERT INTO requests
         (client_name, phone, address, roof_type, roof_type_other, description, desired_date,
          is_urgent, consent, created_by_user_id, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .run(
      row.client_name,
      row.phone,
      row.address,
      row.roof_type,
      row.roof_type_other,
      row.description,
      row.desired_date,
      row.is_urgent ? 1 : 0,
      row.created_by_user_id,
      row.created_at,
      STATUS.NEW,
    )
  return Number(result.lastInsertRowid)
}
