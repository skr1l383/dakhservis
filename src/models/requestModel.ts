import { getDb } from '../db/connect.ts'
import type { RoofType, Status } from '../constants.ts'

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

export function listDispatcherRequests(): DispatcherRequestRow[] {
  return getDb()
    .prepare(
      `SELECT r.*, u.name AS inspector_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.inspector_id
       ORDER BY r.is_urgent DESC, r.created_at ASC, r.id ASC`,
    )
    .all() as unknown as DispatcherRequestRow[]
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
