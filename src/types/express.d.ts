import type { SessionUser } from './session.ts'

declare global {
  namespace Express {
    interface Request {
      /** Працівник, що увійшов; заповнює middleware authenticate або loadUser. */
      user?: SessionUser
    }
  }
}
